document.addEventListener("DOMContentLoaded", function () {
    var storageKey = "selectedProperty";
    var params = new URLSearchParams(window.location.search);

    function readSavedProperty() {
        try {
            var value = JSON.parse(localStorage.getItem(storageKey) || "{}");
            return value && typeof value === "object" ? value : {};
        } catch (error) {
            console.warn("Could not read the selected property from storage.", error);
            return {};
        }
    }

    function saveProperty(property) {
        try {
            localStorage.setItem(storageKey, JSON.stringify(property));
        } catch (error) {
            console.warn("Could not save the selected property.", error);
        }
    }

    function parsePrice(value) {
        var match = String(value || "").match(/(?:KSh|KES)?\s*([\d,]+(?:\.\d+)?)/i);
        if (!match) return 0;

        var amount = Number(match[1].replace(/,/g, ""));
        return Number.isFinite(amount) ? amount : 0;
    }

    function makePropertyId(title) {
        return String(title || "")
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "");
    }

    function getPropertyFromCard(card) {
        var titleElement = card.querySelector("h3");
        var imageElement = card.querySelector("img");
        var title = titleElement ? titleElement.textContent.trim() : "";

        var priceMatch = card.textContent.match(/(?:KSh|KES)\s*[\d,]+(?:\.\d+)?/i);
        var price = parsePrice(priceMatch ? priceMatch[0] : "");

        var location = "";
        var locationIcon = Array.from(card.querySelectorAll(".material-symbols-outlined"))
            .find(function (icon) {
                return icon.textContent.trim() === "location_on";
            });

        if (locationIcon && locationIcon.parentElement) {
            location = locationIcon.parentElement.textContent
                .replace("location_on", "")
                .trim();
        }

        if (!location && title.indexOf(" - ") !== -1) {
            location = title.split(" - ").slice(1).join(" - ").trim();
        }

        if (!title || !price) return null;

        return {
            id: card.dataset.propertyId || makePropertyId(title),
            title: title,
            price: price,
            rent: price,
            location: location,
            image: imageElement ? imageElement.src : ""
        };
    }

    function formatPrice(amount) {
        return "KSh " + Number(amount || 0).toLocaleString("en-KE");
    }

    function buildScheduleUrl(property) {
        var query = new URLSearchParams({
            id: String(property.id || makePropertyId(property.title)),
            property: property.title,
            rent: String(property.rent || property.price)
        });

        if (property.location) query.set("location", property.location);
        return "schedule.html?" + query.toString();
    }

    function buildDetailsUrl(property) {
        var query = new URLSearchParams({
            id: String(property.id),
            property: property.title,
            rent: String(property.price),
            location: property.location || "",
            image: property.image || ""
        });

        return "property-details.html?" + query.toString();
    }

    function renderPropertyDetails(property) {
        var titleElement = document.getElementById("property-title") ||
            document.querySelector("main h1.text-3xl");

        var locationElement = document.getElementById("property-location") ||
            (titleElement && titleElement.parentElement
                ? titleElement.parentElement.querySelector(".text-sm.font-bold")
                : null);

        var priceElement = document.getElementById("property-price") ||
            document.querySelector("main .text-right p.text-primary");

        var heroImage = document.getElementById("main-gallery-image") ||
            document.querySelector("main .aspect-video img");

        var aboutParagraph = document.querySelector("main .w-full.lg\\:w-\\[450px\\] p.text-gray-500.leading-relaxed");
        var detailedDescParagraph = document.querySelector("#description p.text-gray-500");

        var resolvedImg = window.RentifyAPI
            ? window.RentifyAPI.resolveUrl(property.image || property.imageUrl)
            : (property.image || property.imageUrl);

        if (titleElement) titleElement.textContent = property.title;
        if (locationElement && property.location) {
            locationElement.textContent = property.location;
        }
        if (priceElement && property.price) {
            priceElement.textContent = formatPrice(property.price);
        }
        if (heroImage && resolvedImg) {
            heroImage.src = resolvedImg;
            heroImage.alt = property.title;
        }
        if (aboutParagraph && property.description) {
            aboutParagraph.textContent = property.description;
        }
        if (detailedDescParagraph && property.description) {
            detailedDescParagraph.textContent = property.description;
        }

        // Update Landlord / Agent Card if present
        var agentCard = document.querySelector('a[href^="chat.html"]')?.closest(".rounded-3xl");
        if (agentCard && property.landlordName) {
            var agentImg = agentCard.querySelector("img");
            var agentNameEl = agentCard.querySelector("p.font-black");
            var agentBadgeEl = agentCard.querySelector("p.text-primary");
            var chatLink = agentCard.querySelector('a[href^="chat.html"]');

            if (agentNameEl) agentNameEl.textContent = property.landlordName;
            if (agentImg && property.landlordAvatar) {
                agentImg.src = window.RentifyAPI
                    ? window.RentifyAPI.resolveUrl(property.landlordAvatar)
                    : property.landlordAvatar;
            }
            if (agentBadgeEl) {
                var roleLabel = String(property.landlordRole || "LANDLORD").replace("ROLE_", "");
                var isVerified = property.landlordIdentityStatus === "VERIFIED_IDENTITY";
                agentBadgeEl.innerHTML = (isVerified
                    ? '<span class="material-symbols-outlined !text-[14px]">verified</span> Verified '
                    : "") + roleLabel;
            }
            if (chatLink && property.landlordId) {
                chatLink.href = `chat.html?partnerId=${encodeURIComponent(property.landlordId)}&propertyId=${encodeURIComponent(property.id)}`;
            }
        }

        document.querySelectorAll('a[href^="schedule.html"]').forEach(function (link) {
            link.href = buildScheduleUrl(property);
        });

        if (titleElement) {
            document.title = "Rentify - " + property.title;
        }
        saveProperty({
            id: property.id,
            title: property.title,
            price: Number(property.price || 0),
            rent: Number(property.price || 0),
            location: property.location || "",
            image: resolvedImg || "",
            landlordId: property.landlordId || null
        });
    }

    // Keep home-page listing links specific even when opened in a new tab.
    document.querySelectorAll("#property-listings a[href]").forEach(function (link) {
        var property = getPropertyFromCard(link);
        if (property) link.href = buildDetailsUrl(property);
    });

    // Capture listing clicks across Marketplace & Explore
    document.addEventListener("click", function (event) {
        var link = event.target.closest("a");
        if (!link) return;

        var linkUrl = new URL(link.href, window.location.href);
        var isDetailsLink = linkUrl.pathname.toLowerCase().endsWith("/property-details.html");
        var isRecommendation = link.closest("#recommend") && link.getAttribute("href") === "#";

        if (!isDetailsLink && !isRecommendation) return;
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

        var card = link.closest("article") || link.closest(".property-card") || link;
        var property = getPropertyFromCard(card);
        if (!property) return;

        event.preventDefault();
        link.href = buildDetailsUrl(property);
        saveProperty(property);
        window.location.assign(link.href);
    });

    // Only run details hydration if we are on property-details.html
    var isDetailsPage = Boolean(document.getElementById("reviews") && document.getElementById("description"));
    if (!isDetailsPage) return;

    var storedProperty = readSavedProperty();
    var currentTitleElement = document.getElementById("property-title") ||
        document.querySelector("main h1.text-3xl");
    var currentTitle = currentTitleElement ? currentTitleElement.textContent.trim() : "Silver Towers Unit 4B";
    var currentPriceElement = document.getElementById("property-price") ||
        document.querySelector("main .text-right p.text-primary");

    var initialProperty = {
        id: params.get("id") || storedProperty.id || makePropertyId(currentTitle),
        title: params.get("property") || params.get("title") || storedProperty.title || currentTitle,
        price: parsePrice(params.get("rent") || params.get("price")) ||
            Number(storedProperty.price || storedProperty.rent) ||
            parsePrice(currentPriceElement ? currentPriceElement.textContent : "") ||
            75000,
        location: params.get("location") || storedProperty.location || "Kilimani, Nairobi",
        image: params.get("image") || storedProperty.image || ""
    };
    initialProperty.rent = initialProperty.price;
    renderPropertyDetails(initialProperty);

    async function hydrateDetailsFromBackend() {
        if (!window.RentifyAPI) return;
        var rawId = params.get("id");
        var loaded = null;

        try {
            if (rawId && /^\d+$/.test(rawId)) {
                loaded = await window.RentifyAPI.properties.getById(rawId);
            } else {
                var publicList = await window.RentifyAPI.properties.getPublic();
                if (Array.isArray(publicList) && publicList.length > 0) {
                    loaded = publicList.find(function (item) {
                        return item.title && initialProperty.title &&
                            item.title.toLowerCase() === initialProperty.title.toLowerCase();
                    }) || publicList[0];
                }
            }

            if (loaded) {
                loaded.image = window.RentifyAPI.resolveUrl(loaded.imageUrl);
                loaded.rent = loaded.price;
                renderPropertyDetails(loaded);
                wireWishlist(loaded.id);
                loadReviews(loaded.id);
                loadRecommendations(loaded.id);
            }
        } catch (err) {
            console.warn("Could not load backend property details:", err.message);
        }
    }

    async function wireWishlist(propertyId) {
        var wishlistBtn = document.getElementById("wishlist-btn");
        if (!wishlistBtn || !window.RentifyAPI) return;
        var icon = wishlistBtn.querySelector(".material-symbols-outlined");
        var isSaved = false;

        if (window.RentifyAPI.auth.getToken()) {
            try {
                var favs = await window.RentifyAPI.users.getFavorites();
                if (Array.isArray(favs)) {
                    isSaved = favs.some(function (f) { return Number(f.id) === Number(propertyId); });
                    if (icon) icon.classList.toggle("fill-current", isSaved);
                }
            } catch (_) {}
        }

        wishlistBtn.addEventListener("click", async function () {
            if (!window.RentifyAPI.auth.getToken()) return;
            try {
                if (isSaved) {
                    await window.RentifyAPI.users.removeFavorite(propertyId);
                    isSaved = false;
                } else {
                    await window.RentifyAPI.users.addFavorite(propertyId);
                    isSaved = true;
                }
                if (icon) icon.classList.toggle("fill-current", isSaved);
            } catch (err) {
                console.warn("Could not update favorite:", err.message);
            }
        });
    }

    async function loadReviews(propertyId) {
        var reviewsContainer = document.querySelector("#reviews > div");
        if (!reviewsContainer || !window.RentifyAPI) return;

        try {
            var data = await window.RentifyAPI.properties.getReviews(propertyId);
            var items = Array.isArray(data?.items) ? data.items : [];
            var avg = data?.averageRating || 0;
            var total = data?.totalReviews || 0;

            var avgHeading = reviewsContainer.querySelector("h4.text-6xl");
            if (avgHeading && total > 0) {
                avgHeading.innerHTML = `${avg} <span class="text-2xl text-gray-400 dark:text-gray-100 font-normal">/ 5</span>`;
            }
            var totalLabel = reviewsContainer.querySelector("p.uppercase");
            if (totalLabel && total > 0) {
                totalLabel.textContent = `(${total} ${total === 1 ? "Rating" : "Ratings"})`;
            }

            // Inject live reviews section + submission form at the bottom of #reviews
            var liveBlock = document.getElementById("live-reviews-block");
            if (!liveBlock) {
                liveBlock = document.createElement("div");
                liveBlock.id = "live-reviews-block";
                liveBlock.className = "space-y-6 pt-6";
                reviewsContainer.appendChild(liveBlock);
            }

            var reviewsHtml = items.length === 0
                ? '<p class="text-sm text-gray-400">No tenant reviews yet. Be the first to review this property.</p>'
                : items.map(function (r) {
                    var dateText = r.createdAt ? new Date(r.createdAt).toLocaleDateString() : "";
                    return `
                        <div class="p-6 rounded-2xl border border-gray-100 dark:border-gray-700 space-y-2">
                            <div class="flex items-center justify-between">
                                <p class="font-bold text-sm">${r.authorName || "Verified User"}</p>
                                <span class="text-xs font-black text-primary">${"★".repeat(r.rating || 5)}</span>
                            </div>
                            <p class="text-xs text-gray-400">${dateText}</p>
                            <p class="text-sm text-gray-600 dark:text-gray-300">${r.comment || ""}</p>
                        </div>
                    `;
                }).join("");

            liveBlock.innerHTML = `
                <div class="space-y-4">${reviewsHtml}</div>
                <form id="add-review-form" class="p-6 rounded-2xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700 space-y-3">
                    <h4 class="font-bold text-sm uppercase tracking-wider text-primary">Write a Review</h4>
                    <div class="flex items-center gap-3">
                        <label for="review-rating" class="text-xs font-bold text-gray-500">Rating</label>
                        <select id="review-rating" class="rounded-xl border-gray-200 dark:border-gray-700 dark:bg-gray-800 text-xs font-bold">
                            <option value="5">5 Stars</option>
                            <option value="4">4 Stars</option>
                            <option value="3">3 Stars</option>
                            <option value="2">2 Stars</option>
                            <option value="1">1 Star</option>
                        </select>
                    </div>
                    <textarea id="review-comment" rows="3" placeholder="Share your experience viewing or living here..."
                        class="w-full rounded-xl border-gray-200 dark:border-gray-700 dark:bg-gray-800 text-sm"></textarea>
                    <button type="submit" class="px-5 py-2.5 rounded-xl bg-primary text-white text-xs font-bold">Submit Review</button>
                    <p id="review-form-msg" class="text-xs font-semibold hidden"></p>
                </form>
            `;

            document.getElementById("add-review-form")?.addEventListener("submit", async function (e) {
                e.preventDefault();
                var msgEl = document.getElementById("review-form-msg");
                if (!window.RentifyAPI.auth.getToken()) {
                    msgEl.textContent = "Please sign in to submit a review.";
                    msgEl.className = "text-xs font-semibold text-red-500";
                    msgEl.classList.remove("hidden");
                    return;
                }
                var rating = Number(document.getElementById("review-rating").value);
                var comment = document.getElementById("review-comment").value.trim();
                if (!comment) return;

                try {
                    await window.RentifyAPI.properties.addReview(propertyId, rating, comment);
                    await loadReviews(propertyId);
                } catch (err) {
                    msgEl.textContent = err.message || "Could not post review.";
                    msgEl.className = "text-xs font-semibold text-red-500";
                    msgEl.classList.remove("hidden");
                }
            });
        } catch (err) {
            console.warn("Could not load property reviews:", err.message);
        }
    }

    async function loadRecommendations(currentId) {
        var grid = document.querySelector("#recommend .grid");
        if (!grid || !window.RentifyAPI) return;
        try {
            var list = await window.RentifyAPI.properties.getPublic();
            if (!Array.isArray(list) || list.length === 0) return;
            var others = list.filter(function (p) { return Number(p.id) !== Number(currentId); }).slice(0, 6);
            if (others.length === 0) return;

            grid.innerHTML = others.map(function (p) {
                var img = window.RentifyAPI.resolveUrl(p.imageUrl);
                var loc = p.location || [p.sublocation, p.county].filter(Boolean).join(", ");
                var url = buildDetailsUrl({ id: p.id, title: p.title, price: p.price, location: loc, image: img });
                return `
                    <a href="${url}" class="bg-white dark:bg-gray-800 rounded-sm overflow-hidden hover:shadow-lg transition-all border border-gray-100 dark:border-gray-700 group flex flex-col">
                        <div class="aspect-square relative overflow-hidden bg-gray-50">
                            <img src="${img}" alt="${p.title}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500">
                        </div>
                        <div class="p-3">
                            <h3 class="text-xs text-gray-700 dark:text-gray-300 line-clamp-2 mb-2 h-8">${p.title}</h3>
                            <p class="text-primary font-black text-sm mb-1 uppercase tracking-tighter italic">KSh ${Number(p.price || 0).toLocaleString("en-KE")}</p>
                        </div>
                    </a>
                `;
            }).join("");
        } catch (_) {}
    }

    hydrateDetailsFromBackend();
});
