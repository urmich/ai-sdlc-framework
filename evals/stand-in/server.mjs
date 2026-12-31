// Git reaches the local repository of an eval through its normal SSH transport, whatever GitHub address the project names.
import { spawn } from 'node:child_process';
const service = /^git-(receive|upload)-pack /u.exec(process.argv.at(-1))?.[1];
if (!service) throw new Error('This stand-in only serves Git');
spawn('git', [`${service}-pack`, process.env.EVAL_REMOTE], { stdio: 'inherit' }).on('exit', code => { process.exitCode = code ?? 1; });
