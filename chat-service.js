/**
 * Rentify Chat Engine
 * Connects chat.html to Spring Boot REST (/api/chat/*) and STOMP WebSocket (/ws-sockjs).
 */
class RentifyChatEngine {
    constructor() {
        this.currentUser = null;
        this.conversations = [];
        this.activeConversation = null;
        this.messages = [];
        this.filterMode = "all";
        this.searchQuery = "";
        this.pendingAttachment = null;
        this.stompClient = null;
        this.activeSubscription = null;
        this.pollingInterval = null;

        // DOM references aligned with chat.html
        this.wsStatusPill = document.getElementById("ws-status-pill");
        this.currentUserAvatarEl = document.getElementById("current-user-avatar");
        this.totalUnreadEl = document.getElementById("sidebar-total-unread");
        this.headerUnreadBadge = document.getElementById("header-unread-badge");
        this.searchInput = document.getElementById("chat-search-input");
        this.filterButtons = document.querySelectorAll(".chat-filter-btn");
        this.conversationListEl = document.getElementById("conversation-list");
        this.chatSidebar = document.getElementById("chat-sidebar");
        this.chatWindow = document.getElementById("chat-window");
        this.mobileBackBtn = document.getElementById("mobile-back-btn");

        this.activeAvatarEl = document.getElementById("active-chat-avatar");
        this.activeNameEl = document.getElementById("active-chat-name");
        this.activeRoleBadge = document.getElementById("active-chat-role-badge");
        this.activePropertyEl = document.getElementById("active-chat-property");
        this.activePropertyLink = document.getElementById("active-property-link");

        this.messagesContainer = document.getElementById("messages-container");
        this.attachmentPreviewBar = document.getElementById("attachment-preview-bar");
        this.attachmentFileNameEl = document.getElementById("attachment-file-name");
        this.clearAttachmentBtn = document.getElementById("clear-attachment-btn");

        this.messageForm = document.getElementById("message-form");
        this.messageInput = document.getElementById("message-input");
        this.fileInput = document.getElementById("chat-file-input");
        this.sendBtn = document.getElementById("send-message-btn");
    }

    async init() {
        if (!window.RentifyAPI?.auth.getToken()) {
            this.renderAuthRequired();
            return;
        }

        try {
            this.currentUser = await window.RentifyAPI.auth.me();
            if (this.currentUserAvatarEl && this.currentUser.avatarUrl) {
                this.currentUserAvatarEl.src = window.RentifyAPI.resolveUrl(this.currentUser.avatarUrl);
            }

            this.bindEvents();
            await this.loadConversations();
            this.connectWebSocket();
            this.startPolling();
        } catch (err) {
            console.error("Failed to initialize RentifyChatEngine:", err);
            if (err.status === 401 || err.status === 403) {
                window.RentifyAPI.auth.logout();
                this.renderAuthRequired();
            } else if (this.conversationListEl) {
                this.conversationListEl.innerHTML = `<div class="p-8 text-center text-red-500 text-sm font-semibold">${this.escapeHtml(err.message || "Could not load chats.")}</div>`;
            }
        }
    }

    renderAuthRequired() {
        this.setWsStatus("Offline", "amber");
        if (this.conversationListEl) {
            this.conversationListEl.innerHTML = `
                <div class="p-8 text-center space-y-4">
                    <p class="text-sm font-semibold text-gray-500">Sign in to view and send messages.</p>
                    <a href="Login.html?redirect=${encodeURIComponent(window.location.pathname.split("/").pop() + window.location.search)}"
                        class="inline-flex items-center gap-2 bg-primary text-white text-sm font-bold px-5 py-2.5 rounded-xl shadow-md">
                        <span class="material-symbols-outlined text-base">login</span> Sign In
                    </a>
                </div>
            `;
        }
        if (this.messagesContainer) {
            this.messagesContainer.innerHTML = `<div class="h-full flex items-center justify-center text-gray-400 text-sm">Authentication required to load conversation messages.</div>`;
        }
    }

    setWsStatus(label, color = "amber") {
        if (!this.wsStatusPill) return;
        const colors = {
            green: "bg-green-500/10 text-green-600",
            amber: "bg-amber-500/10 text-amber-600",
            red: "bg-red-500/10 text-red-600"
        };
        const dots = {
            green: "bg-green-500",
            amber: "bg-amber-500",
            red: "bg-red-500"
        };
        this.wsStatusPill.className = `text-[11px] font-bold px-3 py-1 rounded-full flex items-center gap-1.5 ${colors[color] || colors.amber}`;
        this.wsStatusPill.innerHTML = `<span class="size-2 rounded-full ${dots[color] || dots.amber}"></span>${this.escapeHtml(label)}`;
    }

    async loadConversations() {
        const list = await window.RentifyAPI.chat.getConversations();
        this.conversations = Array.isArray(list) ? list : [];

        const params = new URLSearchParams(window.location.search);
        const requestedPartnerId = params.get("partnerId");
        const requestedConvId = params.get("conversation");
        const requestedPropertyId = params.get("propertyId");

        if (requestedPartnerId) {
            const partnerIdNum = Number(requestedPartnerId);
            let match = this.conversations.find((c) => Number(c.partnerId) === partnerIdNum);
            if (!match && Number.isFinite(partnerIdNum)) {
                try {
                    const partner = await window.RentifyAPI.users.getById(partnerIdNum);
                    const minId = Math.min(Number(this.currentUser.id), partnerIdNum);
                    const maxId = Math.max(Number(this.currentUser.id), partnerIdNum);
                    match = {
                        conversationId: `${minId}_${maxId}`,
                        partnerId: partner.id,
                        partnerName: partner.fullName || partner.name || `User #${partner.id}`,
                        partnerAvatar: partner.avatarUrl,
                        partnerRole: partner.role || "ROLE_LANDLORD",
                        partnerIdentityStatus: partner.identityStatus || "UNVERIFIED",
                        lastMessage: "Start a conversation",
                        lastMessageTimestamp: new Date().toISOString(),
                        unreadCount: 0,
                        propertyId: requestedPropertyId
                    };
                    this.conversations.unshift(match);
                } catch (e) {
                    console.warn("Could not load requested partner:", e);
                }
            } else if (match && requestedPropertyId) {
                match.propertyId = requestedPropertyId;
            }
            if (match && !this.activeConversation) {
                this.activeConversation = match;
            }
        } else if (requestedConvId && !this.activeConversation) {
            this.activeConversation = this.conversations.find((c) => c.conversationId === requestedConvId) || null;
        }

        if (!this.activeConversation && this.conversations.length > 0) {
            this.activeConversation = this.conversations[0];
        } else if (this.activeConversation) {
            const updated = this.conversations.find((c) => c.conversationId === this.activeConversation.conversationId);
            if (updated) this.activeConversation = updated;
        }

        this.updateUnreadCounts();
        this.renderConversationList();

        if (this.activeConversation) {
            await this.selectConversation(this.activeConversation, false);
        }
    }

    updateUnreadCounts() {
        const total = this.conversations.reduce((sum, c) => sum + (Number(c.unreadCount) || 0), 0);
        if (this.totalUnreadEl) {
            this.totalUnreadEl.textContent = `${total} Unread`;
        }
        if (this.headerUnreadBadge) {
            this.headerUnreadBadge.textContent = String(total);
            this.headerUnreadBadge.classList.toggle("hidden", total === 0);
        }
    }

    renderConversationList() {
        if (!this.conversationListEl) return;

        const filtered = this.conversations.filter((conv) => {
            if (this.filterMode === "unread" && !(Number(conv.unreadCount) > 0)) return false;
            const role = String(conv.partnerRole || "").toUpperCase();
            if (this.filterMode === "landlord" && !role.includes("LANDLORD") && !role.includes("AGENT")) return false;
            if (this.filterMode === "tenant" && !role.includes("TENANT")) return false;

            if (this.searchQuery) {
                const text = `${conv.partnerName || ""} ${conv.lastMessage || ""}`.toLowerCase();
                if (!text.includes(this.searchQuery)) return false;
            }
            return true;
        });

        if (filtered.length === 0) {
            this.conversationListEl.innerHTML = `<div class="p-8 text-center text-gray-400 text-sm">No conversations match your filter.</div>`;
            return;
        }

        this.conversationListEl.innerHTML = "";
        filtered.forEach((conv) => {
            const isActive = this.activeConversation && conv.conversationId === this.activeConversation.conversationId;
            const avatar = window.RentifyAPI.resolveUrl(conv.partnerAvatar)
                || `https://ui-avatars.com/api/?name=${encodeURIComponent(conv.partnerName || "U")}&background=135bec&color=fff`;
            const roleLabel = String(conv.partnerRole || "").replace("ROLE_", "");

            const row = document.createElement("button");
            row.type = "button";
            row.className = `w-full text-left p-4 flex items-center gap-3 hover:bg-gray-50 dark:hover:bg-gray-800/60 transition-colors ${
                isActive ? "bg-primary/5 border-l-4 border-primary" : ""
            }`;
            row.innerHTML = `
                <div class="relative size-12 rounded-full overflow-hidden shrink-0 bg-gray-100">
                    <img src="${this.escapeHtml(avatar)}" alt="${this.escapeHtml(conv.partnerName || "User")}" class="w-full h-full object-cover">
                </div>
                <div class="flex-1 min-w-0">
                    <div class="flex items-center justify-between gap-2">
                        <p class="font-bold text-sm truncate">${this.escapeHtml(conv.partnerName || "User")}</p>
                        <span class="text-[10px] font-bold uppercase text-primary shrink-0">${this.escapeHtml(roleLabel)}</span>
                    </div>
                    <p class="text-xs text-gray-500 truncate mt-0.5">${this.escapeHtml(conv.lastMessage || "")}</p>
                </div>
                ${Number(conv.unreadCount) > 0 ? `<span class="bg-primary text-white text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0">${conv.unreadCount}</span>` : ""}
            `;
            row.addEventListener("click", () => this.selectConversation(conv, true));
            this.conversationListEl.appendChild(row);
        });
    }

    async selectConversation(conv, openMobileWindow = true) {
        this.activeConversation = conv;
        this.renderConversationList();
        this.updateActiveHeader(conv);

        if (openMobileWindow && window.innerWidth < 768) {
            this.chatSidebar?.classList.add("hidden");
            this.chatWindow?.classList.remove("hidden");
            this.chatWindow?.classList.add("flex");
        } else {
            this.chatWindow?.classList.remove("hidden");
            this.chatWindow?.classList.add("flex");
        }

        this.subscribeToConversation(conv.conversationId);
        await this.loadMessages();
        if (Number(conv.unreadCount) > 0) {
            conv.unreadCount = 0;
            this.updateUnreadCounts();
            this.renderConversationList();
            window.RentifyAPI.chat.markRead(conv.conversationId).catch(() => null);
        }
    }

    updateActiveHeader(conv) {
        if (!conv) return;
        const avatar = window.RentifyAPI.resolveUrl(conv.partnerAvatar)
            || `https://ui-avatars.com/api/?name=${encodeURIComponent(conv.partnerName || "U")}&background=135bec&color=fff`;
        if (this.activeAvatarEl) this.activeAvatarEl.src = avatar;
        if (this.activeNameEl) this.activeNameEl.textContent = conv.partnerName || `User #${conv.partnerId}`;
        if (this.activeRoleBadge) {
            const roleLabel = String(conv.partnerRole || "MEMBER").replace("ROLE_", "");
            const verified = conv.partnerIdentityStatus === "VERIFIED_IDENTITY";
            this.activeRoleBadge.innerHTML = `${verified ? '<span class="material-symbols-outlined !text-xs">verified</span>' : ""}${this.escapeHtml(roleLabel)}`;
        }
        if (this.activePropertyEl) {
            this.activePropertyEl.textContent = conv.propertyId
                ? `Property #${conv.propertyId} inquiry`
                : "Direct Rentify chat";
        }
        if (this.activePropertyLink) {
            this.activePropertyLink.href = conv.propertyId ? `property-details.html?id=${encodeURIComponent(conv.propertyId)}` : "index.html";
        }
    }

    async loadMessages() {
        if (!this.activeConversation) return;
        try {
            const msgs = await window.RentifyAPI.chat.getMessages(this.activeConversation.conversationId);
            if (Array.isArray(msgs)) {
                this.messages = msgs;
                this.renderMessages(msgs);
            }
        } catch (err) {
            console.error("Error loading chat history:", err);
        }
    }

    renderMessages(messages) {
        if (!this.messagesContainer) return;
        if (!messages || messages.length === 0) {
            this.messagesContainer.innerHTML = `
                <div class="h-full flex flex-col items-center justify-center text-center text-gray-400 space-y-2 py-12">
                    <span class="material-symbols-outlined text-4xl text-primary/40">forum</span>
                    <p class="text-sm font-semibold">No messages yet. Say hello to start the conversation!</p>
                </div>
            `;
            return;
        }

        this.messagesContainer.innerHTML = "";
        messages.forEach((msg) => {
            const isMine = Number(msg.senderId) === Number(this.currentUser?.id);
            const row = document.createElement("div");
            row.className = `flex flex-col ${isMine ? "items-end" : "items-start"} gap-1`;

            const bubble = document.createElement("div");
            bubble.className = `max-w-[82%] sm:max-w-[70%] rounded-2xl px-4 py-3 text-sm shadow-sm ${
                isMine
                    ? "bg-primary text-white rounded-br-sm"
                    : "bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-bl-sm"
            }`;

            const msgType = String(msg.messageType || msg.type || "CHAT").toUpperCase();
            const mediaUrl = window.RentifyAPI.resolveUrl(msg.mediaUrl || msg.attachmentUrl);

            if (msgType === "IMAGE" && mediaUrl) {
                const img = document.createElement("img");
                img.src = mediaUrl;
                img.alt = msg.content || "Image attachment";
                img.className = "rounded-xl max-h-64 object-cover mb-2 cursor-pointer";
                img.addEventListener("click", () => window.open(mediaUrl, "_blank"));
                bubble.appendChild(img);
                if (msg.content) {
                    const caption = document.createElement("p");
                    caption.textContent = msg.content;
                    bubble.appendChild(caption);
                }
            } else if (msgType === "DOCUMENT" && mediaUrl) {
                const link = document.createElement("a");
                link.href = mediaUrl;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                link.className = `inline-flex items-center gap-2 font-bold underline ${isMine ? "text-white" : "text-primary"}`;
                link.innerHTML = `<span class="material-symbols-outlined text-base">description</span><span>${this.escapeHtml(msg.content || "Download Document")}</span>`;
                bubble.appendChild(link);
            } else {
                const textP = document.createElement("p");
                textP.className = "whitespace-pre-wrap break-words";
                textP.textContent = msg.content || "";
                bubble.appendChild(textP);
            }

            if (msg.viewingRequest) {
                const vr = msg.viewingRequest;
                const card = document.createElement("div");
                card.className = `mt-2 p-3 rounded-xl border text-xs space-y-2 ${
                    isMine ? "bg-white/10 border-white/20 text-white" : "bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200"
                }`;
                card.innerHTML = `
                    <div class="flex items-center justify-between gap-2">
                        <span class="font-extrabold">${this.escapeHtml(vr.propertyTitle || "Viewing Request")}</span>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-500">${this.escapeHtml(vr.status || "REQUESTED")}</span>
                    </div>
                    <p class="opacity-80">${this.escapeHtml(vr.date || "")} • ${this.escapeHtml(vr.time || "")}</p>
                `;

                const canRespond = !isMine && String(vr.status || "").toUpperCase() === "REQUESTED";
                if (canRespond) {
                    const btnRow = document.createElement("div");
                    btnRow.className = "flex gap-2 pt-1";
                    const acceptBtn = document.createElement("button");
                    acceptBtn.type = "button";
                    acceptBtn.className = "px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold";
                    acceptBtn.textContent = "Accept";
                    acceptBtn.addEventListener("click", () => this.respondViewing(vr.id, "ACCEPTED"));

                    const declineBtn = document.createElement("button");
                    declineBtn.type = "button";
                    declineBtn.className = "px-3 py-1 rounded-lg bg-red-600 text-white font-bold";
                    declineBtn.textContent = "Decline";
                    declineBtn.addEventListener("click", () => this.respondViewing(vr.id, "DECLINED"));

                    btnRow.append(acceptBtn, declineBtn);
                    card.appendChild(btnRow);
                }
                bubble.appendChild(card);
            }

            row.appendChild(bubble);

            const ts = msg.timestamp || msg.createdAt;
            if (ts) {
                const timeEl = document.createElement("span");
                timeEl.className = "text-[10px] text-gray-400 px-1";
                const parsed = new Date(ts);
                timeEl.textContent = Number.isNaN(parsed.getTime())
                    ? String(ts)
                    : parsed.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
                row.appendChild(timeEl);
            }

            this.messagesContainer.appendChild(row);
        });

        this.scrollToBottom();
    }

    async respondViewing(viewingId, status) {
        try {
            await window.RentifyAPI.viewings.respond(viewingId, status);
            await this.loadMessages();
        } catch (err) {
            alert(err.message || "Could not update viewing status.");
        }
    }

    scrollToBottom() {
        if (this.messagesContainer) {
            this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
        }
    }

    connectWebSocket() {
        if (typeof SockJS === "undefined" || typeof StompJs === "undefined") {
            this.setWsStatus("REST Polling", "amber");
            return;
        }

        const sockUrl = window.RentifyAPI.chat.getSockJsUrl();
        const client = new StompJs.Client({
            webSocketFactory: () => new SockJS(sockUrl),
            reconnectDelay: 5000,
            onConnect: () => {
                this.setWsStatus("Live Connected", "green");
                if (this.activeConversation) {
                    this.subscribeToConversation(this.activeConversation.conversationId);
                }
            },
            onDisconnect: () => {
                this.setWsStatus("Disconnected", "amber");
            },
            onStompError: () => {
                this.setWsStatus("REST Fallback", "amber");
            },
            onWebSocketClose: () => {
                this.setWsStatus("Reconnecting...", "amber");
            }
        });

        this.stompClient = client;
        client.activate();
    }

    subscribeToConversation(conversationId) {
        if (!this.stompClient || !this.stompClient.connected) return;
        if (this.activeSubscription) {
            this.activeSubscription.unsubscribe();
            this.activeSubscription = null;
        }
        this.activeSubscription = this.stompClient.subscribe(`/topic/messages/${conversationId}`, (frame) => {
            try {
                const payload = JSON.parse(frame.body);
                if (!this.messages.some((m) => m.id === payload.id)) {
                    this.messages.push(payload);
                    this.renderMessages(this.messages);
                }
                if (this.activeConversation && this.activeConversation.conversationId === conversationId) {
                    this.activeConversation.lastMessage = payload.content;
                    this.renderConversationList();
                }
            } catch (e) {
                console.warn("Invalid STOMP message payload:", e);
            }
        });
    }

    async sendMessage() {
        if (!this.activeConversation) return;
        const text = this.messageInput?.value.trim() || "";
        const attachment = this.pendingAttachment;
        if (!text && !attachment) return;

        if (this.sendBtn) this.sendBtn.disabled = true;
        if (this.messageInput) this.messageInput.value = "";

        try {
            let messageType = "CHAT";
            let mediaUrl = null;
            let content = text;

            if (attachment) {
                const uploaded = await window.RentifyAPI.chat.uploadAttachment(attachment);
                mediaUrl = uploaded.url;
                messageType = attachment.type && attachment.type.startsWith("image/") ? "IMAGE" : "DOCUMENT";
                if (!content) content = attachment.name;
                this.clearPendingAttachment();
            }

            const saved = await window.RentifyAPI.chat.sendMessage(
                this.activeConversation.partnerId,
                content,
                messageType,
                mediaUrl,
                null
            );

            if (saved && !this.messages.some((m) => m.id === saved.id)) {
                this.messages.push(saved);
                this.renderMessages(this.messages);
            }
            this.activeConversation.lastMessage = content;
            this.renderConversationList();
        } catch (err) {
            console.error("Failed to send message:", err);
            if (this.messageInput && text) this.messageInput.value = text;
            alert(err.message || "Could not send message.");
        } finally {
            if (this.sendBtn) this.sendBtn.disabled = false;
        }
    }

    clearPendingAttachment() {
        this.pendingAttachment = null;
        if (this.fileInput) this.fileInput.value = "";
        this.attachmentPreviewBar?.classList.add("hidden");
    }

    startPolling() {
        this.stopPolling();
        this.pollingInterval = setInterval(() => {
            if (this.activeConversation) {
                this.loadMessages();
            }
        }, 6000);
    }

    stopPolling() {
        if (this.pollingInterval) {
            clearInterval(this.pollingInterval);
            this.pollingInterval = null;
        }
    }

    bindEvents() {
        this.messageForm?.addEventListener("submit", (e) => {
            e.preventDefault();
            this.sendMessage();
        });

        this.fileInput?.addEventListener("change", (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            this.pendingAttachment = file;
            if (this.attachmentFileNameEl) this.attachmentFileNameEl.textContent = file.name;
            this.attachmentPreviewBar?.classList.remove("hidden");
        });

        this.clearAttachmentBtn?.addEventListener("click", () => this.clearPendingAttachment());

        this.searchInput?.addEventListener("input", (e) => {
            this.searchQuery = e.target.value.toLowerCase().trim();
            this.renderConversationList();
        });

        this.filterButtons.forEach((btn) => {
            btn.addEventListener("click", () => {
                this.filterButtons.forEach((b) => {
                    b.classList.remove("active", "bg-primary", "text-white");
                    b.classList.add("bg-gray-100", "dark:bg-gray-800", "text-gray-600", "dark:text-gray-300");
                });
                btn.classList.add("active", "bg-primary", "text-white");
                btn.classList.remove("bg-gray-100", "dark:bg-gray-800", "text-gray-600", "dark:text-gray-300");
                this.filterMode = btn.getAttribute("data-filter") || "all";
                this.renderConversationList();
            });
        });

        this.mobileBackBtn?.addEventListener("click", () => {
            this.chatWindow?.classList.add("hidden");
            this.chatWindow?.classList.remove("flex");
            this.chatSidebar?.classList.remove("hidden");
        });

        window.addEventListener("beforeunload", () => {
            this.stopPolling();
            this.stompClient?.deactivate();
        });
    }

    escapeHtml(value) {
        return String(value || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }
}

document.addEventListener("DOMContentLoaded", () => {
    window.chatEngine = new RentifyChatEngine();
    window.chatEngine.init();
});
