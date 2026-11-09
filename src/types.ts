export const ANIME_INFO_VERSION = 1 as const;

export interface AnimeInfo {
    readonly version: typeof ANIME_INFO_VERSION;
    readonly id: string;
    readonly title: string;
    readonly anilistId?: number;
    readonly updatedAt: number;
}

export class RateLimitError extends Error {
    constructor() {
        super('Rate limit exceeded');
    }
}

const ONE_HOUR = 1000 * 60 * 60;

export function isInfoOutdated(info: AnimeInfo) {
    const lastUpdatedSince = Date.now() - (info.updatedAt || 0);
    return (
        info.version !== ANIME_INFO_VERSION ||
        lastUpdatedSince > ONE_HOUR * 24 * 2
    );
}
