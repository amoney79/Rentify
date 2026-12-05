/**
 * Rentify Support Center Controller
 * Handles tab switching(Help Center,Safety Tips, Payment Guard, Report Abuse),
 * FAQ filtering, and abuse report subbmission.
 */

const SupportCenterUI = (() => {
    const CONFIG = {
        REPORT_ENDPOINT: "https://localhost:8080/api/support/reports",
        TOKEN_KEY: "rentify_jwt_token",
        USER_KEY: "rentify_user"
    }
})