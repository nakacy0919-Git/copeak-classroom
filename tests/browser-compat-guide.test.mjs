import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const {classify,handoff}=require('../js/browser-compat-guide.js');
test('detect common embedded browsers and iPad webviews without classifying normal Safari',()=>{
 for(const ua of ['Mozilla/5.0 MSTeams/1.0','Mozilla/5.0 GoogleClassroom/1','Mozilla/5.0 Loilo','Mozilla/5.0 Line/14','Mozilla/5.0 Android; wv) Chrome/120','Mozilla/5.0 (iPad) AppleWebKit/605.1'])assert.equal(classify({ua}).embedded,true,ua);
 assert.equal(classify({ua:'Mozilla/5.0 (Macintosh) AppleWebKit/605.1 Safari/605.1',platform:'MacIntel',touch:5}).embedded,false);
 assert.equal(classify({ua:'Mozilla/5.0 (iPhone) AppleWebKit/605.1 CriOS/120'}).embedded,false);
 assert.equal(classify({ua:'Mozilla/5.0 (iPad) AppleWebKit/605.1',standalone:true}).embedded,false);
});
test('handoff never copies authentication secrets, nonces, preview origins, or redirect destinations',()=>{
 const url='https://preview.example/student.html?token=secret&nonce=123#access_token=secret';
 assert.deepEqual(handoff(url),{url:'https://cc.pic-speak-story.com/student',bridge:false,student:true});
 assert.deepEqual(handoff('https://preview.example/vocadash-connect.html?embed=1&nonce=abc'),{url:'https://cc.pic-speak-story.com/student',bridge:true,student:true});
 assert.equal(handoff('https://cc.pic-speak-story.com/teacher?class=abc').url,'https://cc.pic-speak-story.com/teacher');
 assert.equal(handoff('https://cc.pic-speak-story.com/index.html?redirect=evil').url,'https://cc.pic-speak-story.com/');
});
test('guide is available on every Classroom entry page and leaves intentional embedded VocaDash bridge alone',()=>{
 for(const page of ['index.html','student.html','teacher.html','vocadash-connect.html']){
  const html=readFileSync(new URL('../'+page,import.meta.url),'utf8');
  assert.match(html,/src="js\/browser-compat-guide\.js\?v=20261215-ios-check-v5"/);
  assert.match(html,/data-browser-guide/);
 }
 const code=readFileSync(new URL('../js/browser-compat-guide.js',import.meta.url),'utf8');
 assert.match(code,/w\.parent!==w&&target\.bridge/);
 assert.match(code,/const url=target\.url/);
 assert.match(code,/Classroomにログインし、課題を開き直してください/);
 assert.doesNotMatch(code,/fetch\(|sendBeacon\(/);
});

test('LINE marker variants and unknown speech-disabled environments are recognized',()=>{
 assert.equal(classify({ua:'Mozilla/5.0 Safari/605.1 LINE 14.0'}).embedded,true);
 assert.equal(classify({ua:'Mozilla/5.0 Safari/605.1',referrer:'https://liff.line.me/foo',speech:false}).embedded,true);
 assert.equal(classify({ua:'Mozilla/5.0 Safari/605.1',referrer:'https://liff.line.me/foo',speech:true}).embedded,false);
 assert.equal(classify({ua:'Mozilla/5.0',speech:false}).reason,'unsupported');
});

test('responsive guide uses existing official brand and identifies source apps',()=>{
 const {appSource}=require('../js/browser-compat-guide.js');
 assert.equal(appSource('Mozilla LINE/14'),'line');
 assert.equal(appSource('Mozilla MSTeams/1'),'teams');
 assert.equal(appSource('Mozilla GoogleClassroom/1'),'classroom');
 assert.equal(appSource('Mozilla Loilo'),'loilo');
 assert.equal(appSource('Safari/605'),'other');
 const code=readFileSync(new URL('../js/browser-compat-guide.js',import.meta.url),'utf8');
 assert.match(code,/\/assets\/login\/copeak-logo\.png/);
 assert.match(code,/min-width:740px/);assert.match(code,/bcg-window-bar/);
});

test('Teams and Google Classroom links can trigger a guide with a regular browser user agent',()=>{
 const safariUa='Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
 for(const [source,referrer] of [
  ['teams','https://teams.microsoft.com/'],
  ['teams','https://teams.cloud.microsoft/'],
  ['teams','android-app://com.microsoft.teams/'],
  ['classroom','https://classroom.google.com/'],
  ['classroom','android-app://com.google.android.apps.classroom/']
 ]){
  const result=classify({ua:safariUa,referrer});
  assert.equal(result.source,source,referrer);
  assert.equal(result.reason,'app-link',referrer);
  assert.equal(result.embedded,false,referrer);
 }
 assert.equal(classify({ua:safariUa+' Microsoft Teams/7.1'}).reason,'embedded');
 assert.equal(classify({ua:safariUa+' Google Classroom/3.2'}).reason,'embedded');
 assert.equal(classify({ua:safariUa,ancestorOrigins:['https://teams.cloud.microsoft']}).source,'teams');
 assert.equal(classify({ua:safariUa,href:'https://example.com/?open_from=google-classroom'}).reason,'app-link');
 assert.equal(classify({ua:safariUa,href:'https://example.com/?open_from=teams'}).source,'teams');
 assert.equal(classify({ua:safariUa,referrer:'https://teams.microsoft.com.example.org/'}).reason,'ios-check');
 assert.equal(classify({ua:safariUa,referrer:'https://outlook.office.com/'}).reason,'ios-check');
 assert.equal(classify({ua:safariUa,referrer:'https://nam12.safelinks.protection.outlook.com/'}).source,'other');
 assert.equal(classify({ua:safariUa,standalone:true,referrer:'https://teams.microsoft.com/'}).reason,null);
 assert.equal(classify({ua:safariUa}).reason,'ios-check');
 assert.equal(classify({ua:safariUa+' LINE/14',referrer:'https://teams.microsoft.com/'}).source,'line');
 assert.equal(classify({ua:safariUa+' Loilo',href:'https://example.com/?open_from=teams'}).source,'loilo');
 assert.equal(new URL(handoff('https://example.com/?open_from=teams').url).searchParams.has('open_from'),false);
});

// Safari-like iPad app view: neutral fallback rather than false embedded classification.
{
 const ua='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
 const env={ua,platform:'MacIntel',touch:5,speech:true};
 assert.equal(classify(env).reason,'ios-check');
 assert.equal(classify(env).embedded,false);
 assert.equal(classify({...env,standalone:true}).reason,null);
 assert.equal(classify({...env,touch:0}).reason,null);
 assert.equal(classify({...env,ua:ua+' CriOS/120'}).reason,null);
}
