// Only the public, bundled Copeak catalogue; never personal or classroom data.
const SOURCE = 'https://copeak.pic-speak-story.com/data/copeak-library.json';
module.exports = async function handler(req,res) {
  if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'Method not allowed'});}
  try {
    const response=await fetch(SOURCE,{signal:AbortSignal.timeout(12000),redirect:'error',headers:{Accept:'application/json'}});
    if(!response.ok)throw new Error('upstream unavailable');
    const data=await response.json();
    if(!Array.isArray(data.items)||!Array.isArray(data.folders))throw new Error('invalid catalog');
    res.setHeader('Cache-Control','public, s-maxage=300, stale-while-revalidate=600');
    return res.status(200).json({version:data.version,folders:data.folders,items:data.items,retiredWritingTheaterSourceIds:data.retiredWritingTheaterSourceIds||[]});
  }catch(error){res.setHeader('Cache-Control','no-store');return res.status(502).json({error:'Copeak教材ライブラリを取得できませんでした。再読み込みしてください。'});}
};
