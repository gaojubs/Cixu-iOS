import {useEffect, useState} from 'react';
import {family} from './dictionary';

// The words that belong to the word of a card, or none until they are known.
const none=[];
export function useFamily({word, lemma}) {
  const [found, setFound] = useState({word:'', rows:none});
  useEffect(() => {
    let current = true;
    family({word, lemma}).then(rows => { if (current) setFound({word, rows}); }, () => {});
    return () => { current = false; };
  }, [word, lemma]);
  return found.word === word ? found.rows : none;
}
