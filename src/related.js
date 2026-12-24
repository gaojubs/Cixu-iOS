import {useEffect,useState} from 'react';
import {normalize,related} from './dictionary';
import {chinese} from './fuzzy';

// The words that mean about the same as what stands in the search field of the
// library. The list shows what fits by its characters until they are known.
export function useRelated(text) {
  const term=chinese.test(text)?normalize(text):'';
  const [found,setFound]=useState(null);
  useEffect(()=>{
    if (!term) return;
    let current=true;
    const timer=setTimeout(async()=>{
      const words=await related(term).catch(()=>null);
      if (current) setFound({term,words});
    },55);
    return ()=>{current=false;clearTimeout(timer);};
  },[term]);
  return found?.term===term?found.words:null;
}
