import {readingExamples,searchLocal} from './dictionary';
import {inflection} from './exampleWords';
import {prepare} from './meaning';
import {sentenceAudio} from './sentenceAudio';

// What the first word page, the first sentence and the first letter of a search
// would have to wait for. Each step is too short to be noticed.
/** @type {((cards:any[])=>void)[]} */
export const steps=[
  cards=>readingExamples(cards.find(card=>!card.examples)),
  ...Array.from('abcdefghijklmnopqrstuvwxyz',letter=>()=>inflection(letter)),
  cards=>searchLocal('~',cards,1),
  ()=>sentenceAudio(''),
  // The model that compares meanings loads away from the thread that draws.
  ()=>{prepare();},
];
