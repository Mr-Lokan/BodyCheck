// The exporter writes a small, self-contained XLSX using inline strings and
// stored ZIP entries. It runs offline and never sends report data elsewhere.
function reportXlsx(sheets){
 const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
 const sheetNS='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
 const relationNS='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
 const packageNS='http://schemas.openxmlformats.org/package/2006/relationships'
 const contentNS='http://schemas.openxmlformats.org/package/2006/content-types'
 const part='application/vnd.openxmlformats-officedocument.spreadsheetml.'
 const xml=value=>String(value).toWellFormed()
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'')
  .replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[character])
 const column=index=>{
  let name=''
  for(let n=index+1;n>0;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name
  return name
 }
 const headings=sheets.map(({name},i)=>`<sheet name="${xml(name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')
 const sheetRel=sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${relationNS}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')
 const overrides=sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="${part}worksheet+xml"/>`).join('')
 const files=[
  ['[Content_Types].xml',`<Types xmlns="${contentNS}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${part}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${part}styles+xml"/>${overrides}</Types>`],
  ['_rels/.rels',`<Relationships xmlns="${packageNS}"><Relationship Id="rId1" Type="${relationNS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
  ['xl/workbook.xml',`<workbook xmlns="${sheetNS}" xmlns:r="${relationNS}"><bookViews><workbookView/></bookViews><sheets>${headings}</sheets></workbook>`],
  ['xl/_rels/workbook.xml.rels',`<Relationships xmlns="${packageNS}">${sheetRel}<Relationship Id="rId${sheets.length+1}" Type="${relationNS}/styles" Target="styles.xml"/></Relationships>`],
  ['xl/styles.xml',`<styleSheet xmlns="${sheetNS}">
   <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
   <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF176550"/><bgColor indexed="64"/></patternFill></fill></fills>
   <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
   <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
   <cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs>
   <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`]
 ]
 for(const [i,{rows,widths}] of sheets.entries()){
  const columns=widths.map((width,c)=>`<col min="${c+1}" max="${c+1}" width="${width}" customWidth="1"/>`).join('')
  const data=rows.map((row,r)=>{
   const cells=row.map((value,c)=>{
    const ref=column(c)+(r+1)
    if(typeof value==='number'&&Number.isFinite(value))return `<c r="${ref}"><v>${value}</v></c>`
    if(value==null||value==='')return ''
    const string=String(value)
    if(string.length>32767)throw Error('Одна из ячеек превышает лимит Excel в 32 767 символов.')
    const literal=xml(string.replace(/_x[0-9a-f]{4}_/gi,match=>'_x005F_'+match.slice(1)))
    return `<c r="${ref}" t="inlineStr" s="${r===0?1:2}"><is><t xml:space="preserve">${literal}</t></is></c>`
   }).join('')
   return `<row r="${r+1}"${r===0?' ht="30" customHeight="1"':''}>${cells}</row>`
  }).join('')
  const filter=rows.length>1?`<autoFilter ref="A1:${column(widths.length-1)}${rows.length}"/>`:''
  files.push([`xl/worksheets/sheet${i+1}.xml`,`<worksheet xmlns="${sheetNS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columns}</cols><sheetData>${data}</sheetData>${filter}</worksheet>`])
 }
 return zipReport(files.map(([path,source])=>[path,declaration+source]))
}

function zipReport(files){
 const encoder=new TextEncoder(),chunks=[],directories=[]
 const table=Uint32Array.from({length:256},(_,i)=>{
  let crc=i
  for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
  return crc
 })
 const crc32=data=>{
  let crc=0xffffffff
  for(const byte of data)crc=(crc>>>8)^table[(crc^byte)&255]
  return (crc^0xffffffff)>>>0
 }
 const header=(size,words,longs)=>{
  const bytes=new Uint8Array(size),view=new DataView(bytes.buffer)
  for(const [offset,value] of words)view.setUint16(offset,value,true)
  for(const [offset,value] of longs)view.setUint32(offset,value,true)
  return bytes
 }
 let offset=0,directorySize=0
 for(const [path,source] of files){
  const name=encoder.encode(path),data=encoder.encode(source),crc=crc32(data)
  const local=header(30,[[4,20],[12,33],[26,name.length]],[[0,0x04034b50],[14,crc],[18,data.length],[22,data.length]])
  const central=header(46,[[4,20],[6,20],[14,33],[28,name.length]],[[0,0x02014b50],[16,crc],[20,data.length],[24,data.length],[42,offset]])
  chunks.push(local,name,data);directories.push(central,name)
  offset+=local.length+name.length+data.length
  directorySize+=central.length+name.length
 }
 const end=header(22,[[8,files.length],[10,files.length]],[[0,0x06054b50],[12,directorySize],[16,offset]])
 const out=new Uint8Array(offset+directorySize+end.length)
 let position=0
 for(const data of [...chunks,...directories,end]){out.set(data,position);position+=data.length}
 return out
}
