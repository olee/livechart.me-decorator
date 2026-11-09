import { decoratePage } from "./decorate";
import getAnimeInfo, { processAnimeInfo } from "./getAnimeInfo";

console.log('Loading livechart.me toolkit');

declare global {
    interface Window {
        livechartToolkit: {
            [key: string]: unknown;
        };
    }
}

window.livechartToolkit = {
    getAnimeInfo,
};

if (window.location.pathname.startsWith('/schedule')) {
    console.log('Decorating timetable page...');
    decoratePage();
} else {
    const match = window.location.pathname.match(/\/anime\/(\d+)/);
    if (match) {
        const id = match[1];
        console.log('Extracting info from anime page', id);
        processAnimeInfo(document);
    }
}
