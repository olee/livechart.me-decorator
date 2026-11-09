import { createElement, createFragment, createRef } from '@/jsx-factory';
import getAnimeInfo from './getAnimeInfo';
import { loadAnimeInfo } from './persistence';
import type { AnimeInfo } from './types';

import * as anilist from './anilist';
import { delay, getShortName } from './utils';

const anilistStatusRef = createRef<HTMLElement>();

const ANIME_BLOCK_SELECTOR = '.lc-timetable-anime-block';
const ANIME_ID_DATASET_KEYS = ['animeItemId', 'scheduleAnimeId'] as const;
const PROGRESS_BUTTON_SELECTOR = '[data-controller="progress-increment-button"] button, [data-schedule-anime-target=progressJumpButton]';

function getAnimeBlockId(el: HTMLElement): string | undefined {
    for (const key of ANIME_ID_DATASET_KEYS) {
        const id = el.dataset[key];
        if (id) {
            return id;
        }
    }
}

function getEpisodeFromAnimeBlock(el: HTMLElement, progressBtn?: HTMLElement | null): number | undefined {
    const progressRoot = el.querySelector<HTMLElement>('[data-controller="progress-increment-button"]');
    const rangesRaw = progressRoot?.dataset.progressIncrementButtonEpisodeRangesValue;
    if (rangesRaw) {
        try {
            const ranges = JSON.parse(rangesRaw) as unknown;
            if (Array.isArray(ranges) && ranges.length > 0) {
                const last = ranges[ranges.length - 1];
                if (Array.isArray(last) && last.length >= 5) {
                    const episode = Number(last[4]);
                    if (!Number.isNaN(episode)) {
                        return episode;
                    }
                }
            }
        } catch {
            // ignore invalid episode range payloads
        }
    }

    const labelText = el.querySelector('.lc-timetable-anime-block__label')?.textContent;
    const fromLabel = Number(labelText?.match(/EP\s*(\d+)/i)?.[1]);
    if (!Number.isNaN(fromLabel) && fromLabel > 0) {
        return fromLabel;
    }

    // Legacy "Progress to N" title, or "+1 watched" with current progress value
    const fromTitle = Number(progressBtn?.title?.match(/\d+/)?.[0]);
    if (!Number.isNaN(fromTitle) && fromTitle > 0 && progressBtn?.title?.toLowerCase().includes('progress')) {
        return fromTitle;
    }

    const progressValue = Number(progressRoot?.dataset.progressIncrementButtonProgressValue);
    if (!Number.isNaN(progressValue)) {
        return progressValue + 1;
    }
}

export async function decoratePage() {
    const headerMount = document.querySelector<HTMLElement>('.lc-timetable-host')
        ?.previousElementSibling?.children[0];
    if (headerMount) {
        const btn = anilist.isAuthenticated() ? (
            <>
                <button
                    class="lcm3-button flex select-none items-center justify-center lcm3-button--outlined lcm3-button--sm lcm3-button--round"
                    onClick={() => anilist.logout()}
                    title="Logout from AniList"
                >
                    <img class='w-5 mr-2' src='https://anilist.co/img/icons/favicon-32x32.png' />
                    <span class="lcm3-button__label shrink text-center truncate">Logout</span>
                </button>
                <div class='h-8 px-2 rounded-full border border-base-content/20 flex items-center min-w-0'>
                    <img class='w-5 mr-2' src='https://anilist.co/img/icons/favicon-32x32.png' />
                    <span ref={anilistStatusRef} class='truncate'>Logged in</span>
                </div>
            </>
        ) : (
            <a
                class="lcm3-button flex select-none items-center justify-center lcm3-button--outlined lcm3-button--sm lcm3-button--round"
                href={anilist.getLoginUrl()}
                title='Login with AniList'
            >
                <img class='w-5' src='https://anilist.co/img/icons/favicon-32x32.png' />
            </a>
        );
        headerMount.after(...Array.isArray(btn) ? btn : [btn]);
    }

    bindProgressSync();
}

function bindProgressSync() {
    const root = document.querySelector('.lc-timetable-host') || document.body;
    if (!(root instanceof HTMLElement) || root.dataset.anilistProgressBound) {
        return;
    }
    root.dataset.anilistProgressBound = 'true';

    // Delegate clicks so Stimulus re-renders of the +1 button don't drop our hook.
    root.addEventListener('click', async (event) => {
        const target = event.target;
        if (!(target instanceof Element)) {
            return;
        }
        const progressBtn = target.closest(PROGRESS_BUTTON_SELECTOR);
        if (!(progressBtn instanceof HTMLElement)) {
            return;
        }
        const block = progressBtn.closest<HTMLElement>(ANIME_BLOCK_SELECTOR);
        if (!block) {
            return;
        }

        const id = getAnimeBlockId(block);
        if (!id) {
            return;
        }
        const episode = getEpisodeFromAnimeBlock(block, progressBtn);
        if (episode === undefined || Number.isNaN(episode)) {
            console.warn(`[livechart-toolkit] Could not find episode number`);
            return;
        }

        const info = loadAnimeInfo(id) || await getAnimeInfo(id);
        if (!info) {
            console.warn(`[livechart-toolkit] No anime info found for anime id ${id}`);
            return;
        }
        // Delay to complete website interaction
        await delay(100);

        await syncAnilistProgress(info, episode);
    });
}

async function syncAnilistProgress(info: AnimeInfo, episode: number) {
    if (!info.anilistId || !anilist.isAuthenticated()) {
        return;
    }
    const shortTitle = getShortName(info.title);
    let setWatching = true;
    const status = await anilist.getStatus(info.anilistId);
    if (status) {
        if (status.status === 'COMPLETED') {
            setStatus(`Status already complete: "${shortTitle}`);
            return;
        }
        if (status.progress && status.progress >= episode) {
            setStatus(`Episode already watched: "${shortTitle}`);
            return;
        }
        setWatching = Boolean(
            status.status !== 'CURRENT' &&
            status.media?.episodes && episode < status.media.episodes
        );
        setStatus(`Updating "${shortTitle}"...`);
    } else {
        setStatus(`Adding "${shortTitle}"...`);
    }
    try {
        await anilist.updateProgress(info.anilistId, episode, setWatching);
        setStatus(`Updated "${shortTitle}" to episode ${episode}`);
    } catch (error) {
        console.error('[livechart-toolkit] Failed to update progress on AniList', error);
        setStatus(`Error updating "${shortTitle}"`, true);
    }
}

function setStatus(status: string, error?: boolean) {
    if (!anilistStatusRef.current) {
        return;
    }
    anilistStatusRef.current.textContent = status;
    if (error) {
        anilistStatusRef.current.classList.add('text-error');
    } else {
        anilistStatusRef.current.classList.remove('text-error');
    }
}
