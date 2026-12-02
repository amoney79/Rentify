document.addEventListener("DOMContentLoaded", () => {
    const  apiBase = document.body.dataset.apiBase || "";
    const form = document.getElementById("kyc-form");
    const docNuumberInput = document.getElementById("id-number");
    const submitBtn = document.getElementById("submit-btn");
    const SubmitLabel = document.getElementById("submit-label");
    const errorEl =  document.getElementById("form-error");

    const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

});