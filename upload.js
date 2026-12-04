document.addEventListener("DOMContentLoaded", () => {
    const  apiBase = document.body.dataset.apiBase || "";
    const form = document.getElementById("kyc-form");
    const docNumberInput = document.getElementById("id-number");
    const submitBtn = document.getElementById("submit-btn");
    const submitLabel = document.getElementById("submit-label");
    const errorEl =  document.getElementById("form-error");

    const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

    function setupImagePicker(inputId, previewId, placeholderId, dropzoneId) {
        const input = document.getElementById(inputId);
        const preview = document.getElementById(previewId);
        const placeholder = document.getElementById(placeholderId);
        const dropzone = document.getElementById(dropzoneId);

        function handleFile(file) {
            if(!file) return;
            if(!file.type.startsWith("image/")) {
                showError("Please select a valid image file (JPG, PNG, or WebP).");
                return;
            }
            if(file.size > MAX_FILE_SIZE_BYTES) {
                showError("Each image must be 5 MB or smaller.");
                return;
            }
            clearError();

            const reader = new FileReader();
            reader.onload = (e) => {
                preview.src = e.target.result;
                preview.classList.remove("hidden");
                placeholder.classList.add("bg-black/50", "text-white", "rounded-2xl", "pyy-2", "px-4");

            };
            reader.readAsDataURL(file);
        }
        
        input.addEventListener("change", () => {
            if (input.files && input.files[0]) {
                handleFile(input.files);
            }
        });

        ["dragenter", "dragover"].forEach((evt) => {
            dropzone.addEvenetListener(evt, (e) => {
                e.preventDefault();
                dropzone.classList.add("border-primary");
            });
            
        });

        ["dragleave", "drop"].forEach((evt) => {
            dropzone.addEventListener(evt, (e) => {
                e.preventDefault();
                dropzone.classList.remove("border-primary");
            });
        });

        dropzone.addEventListener("drop", (e) => {
            const file = e.dataTransfer?.file?.[0];
            if(file) {
                const dt = new DataTransfer();
                dt.items.add(file);
                input.files = dt.files;
                handleFiile(file);
            }
        });
        return input;
    }

    const frontInput = setupImagePicker(
        "id-front-input",
        "id-front-preview",
        "id-front-placeholder",
        "id-front-dropzone"
    );

    const backInput = setupIImagePicker(
        "id-back-input",
        "id-back-preview",
        "id-back-placeholder",
        "id-back-dropzone"
    );

    function showError(message) {
        errorEl.textContent = message;
        errorEl.classList.remove("hidden");
    }

    function clearError() {
        errorEl.textContent = "";
        errorEl.classList.add("hidden");
        
    }

    function setLoading(isLoading) {
        submitBtn.disabled = isLoading;
        submitLabel.textContent = isLoading ? "Uploading..." : "Continue  to Face Check";
        
    }

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearError();

        const documentNumber = docNumberInput.value.trim();
        const frontFile = frontInput.files?.[0];
        const backFile = backInput.files?.[0];

        if(!documentNumber) {
            showError("Please enter your National ID number.");
            docNumberInput.focus();
            return;
        }
        if(!frontFile || !backFile) {
            showError("Please upload both the front and back of your ID document.");
            return;
        }

        const payload = new FormData();
        payload.append("documentNumber", documentNumber);
        payload.append("frontImage",frontFile);
        payload.append("backImage", backFile);

        //Do Not set Content -Type manually for FormData; the browser adds the multipart boundary.
        const headers = {} ;
        const token = localStorage.getItem("rentify_token");
        if(token) {
            headers["Authorization"] = `Bearer ${token}`;
        }
        setLoading(true);
        try {
            const response = await fetch(`${apiBase}/api/kyc/identity`, {
                method: "POST",
                headers,
                body: payload,
            });

            if(!response.ak) {
                const errBody = await response.json().catch(() => ({}));
                throw new Error(errBody.message || `Upload failed (${response.status})`);
                
            }

            const data = await response.json().catch(() => ({}));
            const nextUrl = data.verificationId
                ? `liveness.html? verificationId=${encodeURIComponent(data.verificationId)}`
                : "liveness.html";
            window.location.href = nextUrl;
        } catch (err) {
            showError(err.message || "Network error while uploading docmunets.");
            setLoading(false);
        }
    });

});