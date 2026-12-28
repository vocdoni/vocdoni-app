// These toasts stay until closed. A fixed id makes a repeat update the open one, and lets the
// actions that outdate it (sign-in, unlink, logout) close it.
export const OAUTH_ERROR_TOAST_ID = 'oauth-error'
// Apart from the other errors: its text says what to do after a password sign-in, so it outlives one.
export const OAUTH_LINK_REQUIRED_TOAST_ID = 'oauth-link-required'
export const OAUTH_LINKED_TOAST_ID = 'oauth-linked'
