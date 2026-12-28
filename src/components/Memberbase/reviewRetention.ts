// How many days a row waiting in To review is kept before the backend drops it: MemberReviewRetention in saas-backend's
// db/org_member_reviews.go, counted from when the row was queued
export const REVIEW_RETENTION_DAYS = 30
