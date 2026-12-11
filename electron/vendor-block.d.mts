export declare const BLOCKED_HOST_SUFFIXES: readonly string[];
export declare function isBlockedHost(host: unknown): boolean;
export declare function isBlockedUrl(target: unknown): boolean;
export declare function installFetchBlock(scope?: { fetch?: unknown }): void;
