import {wallpaperNames} from './appearance';

// Made by scripts/build-wallpapers.py. The tall picture belongs to the home
// page, the soft ones lie behind text by day and at night. Static imports keep
// all of them in the app and in every update of it.
const artwork={
  ice:{tall:[require('../assets/wallpapers/ice-tall.webp'),require('../assets/wallpapers/ice-tall-night.webp')],
    soft:[require('../assets/wallpapers/ice-day.webp'),require('../assets/wallpapers/ice-night.webp')]},
  tide:{tall:[require('../assets/wallpapers/tide-tall.webp')],
    soft:[require('../assets/wallpapers/tide-day.webp'),require('../assets/wallpapers/tide-night.webp')]},
  dawn:{tall:[require('../assets/wallpapers/dawn-tall.webp')],
    soft:[require('../assets/wallpapers/dawn-day.webp'),require('../assets/wallpapers/dawn-night.webp')]},
  frost:{tall:[require('../assets/wallpapers/frost-tall.webp')],
    soft:[require('../assets/wallpapers/frost-day.webp'),require('../assets/wallpapers/frost-night.webp')]},
  iris:{tall:[require('../assets/wallpapers/iris-tall.webp')],
    soft:[require('../assets/wallpapers/iris-day.webp'),require('../assets/wallpapers/iris-night.webp')]},
};

export const wallpapers=Object.entries(wallpaperNames).map(([id,title])=>({id,title}));
/** @returns {{source:number,shade:number}} */
export function picture(id,dark,soft) {
  const {tall,soft:quiet}=artwork[id]||artwork.ice;
  // A photograph taken by day is a little darker at night. Ice has its own.
  return soft?{source:quiet[dark?1:0],shade:0}:{source:dark&&tall[1]||tall[0],shade:dark&&!tall[1]?.3:0};
}
