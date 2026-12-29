// Deploy as a web app: Execute as me, access Anyone. The sheet stays private.
// Set Script Properties SPREADSHEET_ID and GATEWAY_TOKEN first.
function doPost(e) {
  try {
    const input=JSON.parse(e.postData.contents);
    const props=PropertiesService.getScriptProperties();
    const actual=String(input.token||'');
    const expected=String(props.getProperty('GATEWAY_TOKEN')||'');
    if (!expected || actual.length!==expected.length || !constantTimeEqual(actual,expected))
      return output({ok:false,error:'unauthorized'});
    const ss=SpreadsheetApp.openById(props.getProperty('SPREADSHEET_ID'));
    if (input.action==='read') {
      const lock=LockService.getScriptLock();
      if (!lock.tryLock(10000)) return output({ok:false,error:'conflict'});
      try {
      const meta=ss.getSheetByName('Meta');
      const records=ss.getSheetByName('Records');
      const events=ss.getSheetByName('Events');
      if (!meta||!records||!events) throw Error('Missing sheet tab');
      const r=records.getLastRow()>1?records.getRange(2,1,records.getLastRow()-1,3).getValues():[];
      const v=events.getLastRow()>1?events.getRange(2,3,events.getLastRow()-1,1).getValues().map(row=>row[0]):[];
      return output({ok:true,revision:Number(meta.getRange('A2').getValue())||0,records:r,events:v});
      } finally {lock.releaseLock();}
    }
    if (input.action==='commit') {
      if (!Array.isArray(input.changes)||input.changes.length>100||JSON.stringify(input.changes).length>45000)
        return output({ok:false,error:'invalid changes'});
      const lock=LockService.getScriptLock();
      if (!lock.tryLock(10000)) return output({ok:false,error:'conflict'});
      try {
        const meta=ss.getSheetByName('Meta');
        const events=ss.getSheetByName('Events');
        const revision=Number(meta.getRange('A2').getValue())||0;
        if (revision!==Number(input.revision)) return output({ok:false,error:'conflict'});
        // One event contains the whole logical transaction.
        events.appendRow([revision+1,new Date().toISOString(),JSON.stringify(input.changes)]);
        meta.getRange('A2').setValue(revision+1);
        SpreadsheetApp.flush();
        return output({ok:true,revision:revision+1});
      } finally {lock.releaseLock();}
    }
    return output({ok:false,error:'invalid action'});
  } catch (err) {
    console.error(String(err));
    return output({ok:false,error:'gateway failure'});
  }
}
function constantTimeEqual(a,b) {
  let diff=0;
  for(let i=0;i<a.length;i++) diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
function output(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
