/** Settings for the demo app. Change values here, not in the code. */

export const HOST = '127.0.0.1';
// Not 4190: browsers and Node refuse that port (it is on the "bad ports" list of the fetch standard).
export const DEFAULT_PORT = 4191;

/** How an answer is cut into pieces and paced when it is streamed. */
export const STREAM = { minChunkChars: 3, maxChunkChars: 12, minDelayMs: 1, maxDelayMs: 6 };

/** Share of the answer that still arrives when the "truncate-stream" fault is on. */
export const TRUNCATED_SHARE = 0.6;

export const LIMITS = { messageChars: 500, bodyBytes: 10_000, conversations: 2_000 };
