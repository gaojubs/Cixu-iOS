'use strict';

// On iPhone the files of the app lie there like any others.
/** @type {(asset:number) => null | ((file:any,start?:number,length?:number) => Promise<number>)} */
const packed = () => null;
module.exports = { packed };
