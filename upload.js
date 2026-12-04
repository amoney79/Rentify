document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("kyc-form");
    const docNumberInput = document.getElementById("id-number");
    const submitBtn = document.getElementById("submit-btn");
    const submitLabel = document.getElementById("submit-label");
    const errorEl = document.getElementById("form-error");

    const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

    function showError(message) {
        errorEl.textContent = message;
        errorEl.classList.remove("hidden");
    }

    function clearError() {
        errorEl.textContent = "";
        errorEl.classList.add("hidden");
    }

    function setupImagePicker(inputId, previewId, placeholderId, dropzoneId) {
        const input = document.getElementById(inputId);
        const preview = document.getElementById(previewId);
        const placeholder = document.getElementById(placeholderId);
        const dropzone = document.getElementById(dropzoneId);

        function handleFile(file) {
            if (!file) return;
            if (!file.type || !file.type.startsWith("image/")) {
                showError("Please select a valid image file (JPG, PNG, or WebP).");
                return;
            }
            if (file.size > MAX_FILE_SIZE_BYTES) {
                showError("Each image must be 5 MB or smaller.");
                return;
            }
            clearError();

            const reader = new FileReader();
            reader.onload = (e) => {
                preview.src = e.target.result;
                preview.classList.remove("hidden");
                placeholder.classList.add("bg-black/50", "text-white", "rounded-2xl", "py-2", "px-4");
            };
            reader.readAsDataURL(file);
        }

        input.addEventListener("change", () => {
            if (input.files && input.files[0]) {
                handleFile(input.files[0]);
            }
        });

        ["dragenter", "dragover"].forEach((evt) => {
            dropzone.addEventListener(evt, (e) => {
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
            const file = e.dataTransfer?.files?.[0];
            if (file) {
                const dt = new DataTransfer();
                dt.items.add(file);
                input.files = dt.files;
                handleFile(file);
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

    const backInput = setupImagePicker(
        "id-back-input",
        "id-back-preview",
        "id-back-placeholder",
        "id-back-dropzone"
    );

    function setLoading(isLoading) {
        submitBtn.disabled = isLoading;
        submitLabel.textContent = isLoading ? "Uploading..." : "Continue to Face Check";
    }

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearError();

        if (!window.RentifyAPI?.auth.getToken()) {
            showError("Please sign in first before submitting verification documents.");
            setTimeout(() => {
                window.location.href = `Login.html?redirect=${encodeURIComponent("upload.html")}`;
            }, 1200);
            return;
        }

        const documentNumber = docNumberInput.value.trim();
        const frontFile = frontInput.files?.[0];
        const backFile = backInput.files?.[0];

        if (!documentNumber) {
            showError("Please enter your National ID number.");
            docNumberInput.focus();
            return;
        }
        if (!frontFile) {
            showError("Please upload the front of your ID document.");
            return;
        }

        setLoading(true);
        try {
            const data = await window.RentifyAPI.verification.uploadId({
                frontFile,
                backFile,
                idNumber: documentNumber,
                documentType: "NATIONAL_ID_FRONT"
            });

            const verificationId = data?.id || data?.verificationId;
            const nextUrl = verificationId
                ? `liveness.html?verificationId=${encodeURIComponent(verificationId)}`
                : "liveness.html";
            window.location.href = nextUrl;
        } catch (err) {
            showError(err.message || "Network error while uploading documents.");
            setLoading(false);
        }
    });
});
