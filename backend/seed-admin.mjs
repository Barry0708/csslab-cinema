import {randomBytes,pbkdf2Sync} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
const pw=readFileSync(0,'utf8').replace(/\r?\n$/,'')
if(!pw.trim()||pw.length>1024)throw Error('Password required')
const salt=randomBytes(32).toString('hex')
const hash='pbkdf2:100000:'+salt+':'+pbkdf2Sync(pw,salt,100000,32,'sha256').toString('base64')
writeFileSync('admin-private.sql',"INSERT INTO members(id,name,secret) VALUES(1,'Barry','"+hash+"');\n",{mode:0o600,flag:'wx'})
