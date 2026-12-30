/* Makes the sounds with ElevenLabs's sound generator and prepares them for the page.
     node tools/sounds.mjs                 makes whatever is missing
     node tools/sounds.mjs robin-2 rain    makes those again
   Only what is made is levelled and entered in sounds.json; the rest of the page's sounds are left as they are.
   The key is read from ELEVENLABS_API_KEY, or from the login keychain under the service elevenlabs-api.
   The originals are kept in sounds/raw (not used by the page); the levelled files and sounds.json are written to sounds.
   Those of the railway, whose names begin with rail-, are entered in railway.json instead, which the page reads only when it has the railway. */
import { execFileSync } from 'node:child_process'; import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
const root = new URL('../sounds/', import.meta.url).pathname, raw = root + 'raw/'; mkdirSync(raw, { recursive: true });
const FR = ', close clear field recording of a wild bird, natural, quiet background, no music, no people, no other birds', A = ', natural field recording, steady and even, no birds, no voices, no music, no traffic';
// name: [kind, seconds, takes, prompt]
const LIST = {
  wind: ['loop', 24, 1, 'Wind blowing steadily across open grassland, soft low airy rush with gentle swells' + A], moorwind: ['loop', 24, 1, 'Strong wind over a bare high moor, deep buffeting and soft whistling through heather' + A],
  leaves: ['loop', 24, 1, 'Breeze rustling the leaves of large oak and beech trees in a summer wood' + A], rain: ['loop', 24, 1, 'Light steady rain falling on grass and leaves in open country' + A], downpour: ['loop', 24, 1, 'Heavy rain pouring down on grass, leaves and earth in open country' + A + ', no thunder'],
  brook: ['loop', 24, 1, 'Small clear stream trickling and babbling over stones, close' + A], river: ['loop', 24, 1, 'Wide shallow river flowing steadily, smooth continuous rushing water' + A], spate: ['loop', 24, 1, 'Powerful river in flood after heavy rain, deep continuous roar of water' + A],
  meadow: ['loop', 24, 1, 'Summer meadow in warm sun, soft grasshoppers chirring in long grass and a few passing bees, quiet, natural field recording, no birds, no voices, no music'],
  blackbird: ['call', 6, 10, 'One male common blackbird (Turdus merula) singing, rich mellow fluting phrases each ending in a thin chatter' + FR], robin: ['call', 5, 8, 'One European robin (Erithacus rubecula) singing, thin silvery liquid warbling phrase' + FR],
  wren: ['call', 5, 6, 'One Eurasian wren (Troglodytes troglodytes) singing, loud fast shrill song with a rattling trill' + FR], chiffchaff: ['call', 5, 5, 'One common chiffchaff (Phylloscopus collybita) singing, steady alternating two-note chiff chaff chiff chaff' + FR],
  greattit: ['call', 4, 6, 'One great tit (Parus major) singing, repeated bright two-note teacher teacher teacher' + FR], cuckoo: ['call', 6, 1, 'One common cuckoo (Cuculus canorus) calling cuck-oo, cuck-oo, cuck-oo, slow and regular, hollow mellow two-note call' + FR],
  woodpigeon: ['call', 6, 4, 'One common wood pigeon (Columba palumbus) cooing, soft husky five-note coo COO coo coo-coo, repeated' + FR], lark: ['call', 14, 5, 'One Eurasian skylark (Alauda arvensis) singing in flight high overhead, continuous rapid trilling and warbling' + FR],
  soar: ['call', 3, 2, 'One common buzzard (Buteo buteo) calling in flight, plaintive descending mewing pee-yow' + FR],
  curlew: ['call', 7, 3, 'One Eurasian curlew (Numenius arquata) on a moor, rising cur-lee calls running into a long bubbling trill' + FR], lapwing: ['call', 3, 2, 'One northern lapwing (Vanellus vanellus) display call, wheezy rising pee-wit' + FR],
  ducks: ['call', 3, 2, 'One female mallard duck quacking a short descending series of quacks on a river' + FR], owl: ['call', 7, 2, 'One male tawny owl (Strix aluco) hooting at night, long hoo, a pause, then a wavering hooo' + FR],
  cascade: ['loop', 20, 1, 'Small mountain waterfall about two metres high splashing into a rock pool, close, bright splashing and gurgling' + A], waterfall: ['loop', 20, 1, 'Powerful waterfall plunging over a rock face into a deep pool, full heavy roar with fine hissing spray' + A],
  lapping: ['loop', 20, 1, 'Small gentle waves lapping on the stony shore of a quiet lake, slow irregular soft slaps and trickles' + A], bee: ['loop', 10, 1, 'One bumblebee buzzing from flower to flower, very close, soft low buzz rising and falling, quiet background, no birds, no music'],
  underwater: ['loop', 24, 1, 'Hydrophone recording under the surface of a calm clear river, deep muffled soft low rumble of moving water, gentle gurgles, a few small bubbles, enclosed and peaceful, no splashing, no voices, no music'],
  undertow: ['loop', 20, 1, 'Hydrophone recording under the water beside a waterfall, dense churning roar of bubbles heard from below, muffled and deep, steady, no voices, no music'],
  plunge: ['call', 3, 2, 'One person ducking under the surface of a lake, a soft splash that turns at once into a muffled rush of underwater bubbles, no voices, no music'], emerge: ['call', 3, 2, 'One person surfacing from under the water of a quiet lake, water streaming and dripping off, a short splash, no breath, no voices, no music'],
  geese: ['call', 5, 2, 'Small flock of greylag geese (Anser anser) honking in flight, loud nasal aahng-ung-ung' + FR], swan: ['call', 4, 2, 'One mute swan (Cygnus olor) soft snorting grunt and hiss on a lake' + FR],
  coot: ['call', 2, 2, 'One Eurasian coot (Fulica atra) calling, short sharp high kowk kowk' + FR], kite: ['call', 5, 2, 'One red kite (Milvus milvus) in flight, thin high mewing whistle weee-oo ee-oo ee-oo' + FR],
  kestrel: ['call', 3, 2, 'One common kestrel (Falco tinnunculus) calling, rapid shrill kee-kee-kee-kee' + FR], magpie: ['call', 2, 2, 'One Eurasian magpie (Pica pica) harsh rattling chattering call' + FR],
  grouse: ['call', 4, 2, 'One red grouse (Lagopus lagopus scotica) on a moor, rapid guttural go-back go-back go-back call' + FR],
  thunder: ['call', 11, 3, 'Single loud close thunder crack followed by a long rolling rumble, outdoors, no rain, no voices, no music'], rumble: ['call', 12, 3, 'Single distant thunder, deep soft long rolling rumble across hills, no rain, no voices, no music'],
  'step-grass': ['steps', 10, 1, 'One person walking slowly through grass in leather boots, each soft footstep clearly separate, close recording, no voices, no music'], 'step-leaves': ['steps', 10, 1, 'One person walking slowly on dry fallen leaves and twigs in a wood, each crunching footstep clearly separate, close recording, no voices, no music'],
  'step-earth': ['steps', 10, 1, 'One person walking slowly along a soft earth footpath across a field, soft-soled shoes on packed soil with a little loose grit, each muffled soft thud clearly separate, quiet and low, no hard surface, no stone, no tapping heels, close recording, no voices, no music'], 'step-gravel': ['steps', 10, 1, 'One person walking slowly on loose river gravel and pebbles in boots, each footstep clearly separate, close recording, no voices, no music'],
  'step-mud': ['steps', 10, 1, 'One person walking slowly in wet mud and soaked grass in boots, each squelching footstep clearly separate, close recording, no voices, no music'], 'step-water': ['steps', 10, 1, 'One person wading slowly through a shallow stream, each splashing step clearly separate, close recording, no voices, no music'],
};
const T = ', close clear recording, no music, no voices, no birds';
Object.assign(LIST, {
  'rail-chuff': ['steps', 12, 2, 'Steam locomotive starting very slowly, a few heavy separate exhaust chuffs from the chimney with a full second of near silence between them, each a short deep powerful blast of steam, no whistle, no wheels' + T],
  'rail-simmer': ['loop', 20, 1, 'Large steam locomotive standing still, soft steady hiss of steam and quiet simmering of the boiler, faint draught of the fire, no whistle, no chuffing, no movement' + T],
  'rail-whistle': ['call', 5, 3, 'British Great Western Railway steam locomotive whistle, one long clear high steady note on a brass whistle, heard outdoors with open country echo, no chuffing' + T],
  'rail-pip': ['call', 2, 2, 'British Great Western Railway steam locomotive whistle, one very short sharp high pip on a brass whistle, outdoors, no chuffing' + T],
  'rail-inside': ['loop', 24, 1, 'Inside a 1930s wooden railway carriage compartment travelling at speed, deep soft steady rumble of wheels on steel rail and gentle creaking of woodwork, windows closed, no clicking of rail joints, no engine, no announcements' + T],
  'rail-roll': ['loop', 20, 1, 'Heavy railway carriages rolling steadily along steel rails, heard from beside the line, continuous deep metallic rumble and hum of wheels, no engine, no whistle, no rail joints' + T],
  'rail-clack': ['steps', 12, 2, 'Railway carriage wheels passing slowly over rail joints heard from inside the carriage, separate single solid clacks with a full second between them, dull heavy metallic knock, no engine, no whistle' + T],
  'rail-blow': ['loop', 16, 1, 'Safety valves of a steam locomotive blowing off, continuous loud powerful roar of escaping steam, no whistle, no chuffing' + T],
  'rail-cocks': ['loop', 10, 1, 'Steam locomotive cylinder drain cocks open, continuous loud wet hissing jet of steam near the ground, no whistle, no chuffing' + T],
  'rail-brake': ['call', 7, 2, 'Old steam train coming to a halt, cast iron brake blocks grinding and squealing softly on the wheels, then a last groan and stillness, no whistle, no chuffing' + T],
  'rail-door': ['call', 2, 2, 'Sliding wooden door of an old railway carriage compartment rolling open on its track and stopping with a soft knock' + T],
  'rail-step': ['steps', 10, 1, 'One person walking slowly along the carpeted wooden floor of an old railway carriage, each soft dull footstep clearly separate' + T],
  'rail-bore': ['loop', 16, 1, 'Inside a railway carriage passing through a long brick tunnel, enclosed booming low roar and rush of air, windows closed, no whistle, no engine' + T],
});
// how the later takes of a song differ from the first, so that they are not the same phrase again
const VARY = {
  blackbird: ['', '', '', ', a slow low opening phrase of three fluted notes', ', two short phrases with a long pause between them', ', a rising phrase that ends in a high squeaky twitter', ', a lazy descending phrase, relaxed evening song', ', a quick bright phrase with a yodelling turn in the middle', ', a phrase of repeated double notes, then a soft warble', ', distant and echoing at dusk in a wood, one long mellow phrase'],
  robin: ['', '', '', ', very high thin silvery opening above four kilohertz, then a tumbling run of tiny notes', ', slow wistful autumn song with drawn-out notes', ', short phrase of rapid trickling notes', ', two phrases, the second lower than the first', ', high thin glassy notes, a sparkling trickle, no low notes'],
  wren: ['', '', ', short song with one long rattling trill in the middle', ', two trills at different pitches', ', very fast song that ends abruptly', ', a little further off among undergrowth'],
  greattit: ['', '', ', slower and lower two-note see-saw', ', quick high tea-cher tea-cher', ', three-note variant tea-tea-cher', ', a few scolding churrs then two-note song'],
  chiffchaff: ['', '', ', slow uneven rhythm', ', faster and further off in tall trees', ', with soft trrt notes between the phrases'],
  woodpigeon: ['', '', ', deep and close, two rounds', ', far off across a wood'], lark: ['', '', '', ', with many repeated short trills', ', high and distant, with mimicry and buzzing trills'],
  curlew: ['', '', ', only a few slow cur-lee calls, lonely and far off'],
  'rail-whistle': ['', ', two notes, a short one and then a long one', ', a long note that falls a little in pitch as it ends'], 'rail-chuff': ['', ', softer and hollower'], 'rail-clack': ['', ', in close pairs, clickety-clack']
};
let key = process.env.ELEVENLABS_API_KEY; const again = new Set(process.argv.slice(2)); let spent = 0;
async function make(name, [kind, secs, , words]) {
  const text = words + (VARY[name.replace(/-\d+$/, '')]?.[+(name.match(/-(\d+)$/)?.[1] || 1) - 1] || '');
  key ||= execFileSync('security', ['find-generic-password', '-s', 'elevenlabs-api', '-w']).toString().trim();
  for (let k = 0; ; k++) { const r = await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_192', { method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ text, duration_seconds: secs, prompt_influence: kind === 'loop' ? 0.5 : 0.65, loop: kind === 'loop', model_id: 'eleven_text_to_sound_v2' }) });
    if (r.ok) { spent += +r.headers.get('character-cost') || 0; writeFileSync(raw + name + '.mp3', Buffer.from(await r.arrayBuffer())); console.log('made', name); return; } if (k > 4 || ![429, 500, 502, 503].includes(r.status)) throw new Error(name + ' ' + r.status + ' ' + (await r.text()).slice(0, 300)); await new Promise(q => setTimeout(q, 2000 * (k + 1))); }
}
const jobs = []; for (const [n, d] of Object.entries(LIST)) for (let i = 1; i <= d[2]; i++) { const name = d[0] === 'call' || d[2] > 1 ? `${n}-${i}` : n; jobs.push([name, n, d]); }
const todo = jobs.filter(([name, n]) => again.has(name) || again.has(n) || !existsSync(raw + name + '.mp3')), fresh = new Set(todo.map(j => j[0])); await Promise.all([0, 1, 2, 3].map(async () => { for (let j; (j = todo.shift());) await make(j[0], j[2]); }));
// levelling: loops to one loudness, calls and steps trimmed of silence and brought to one peak
const SR = 44100, read = f => existsSync(root + f) ? JSON.parse(readFileSync(root + f)) : {}, wild = read('sounds.json'), rail = read('railway.json'); for (const [name, n, [kind]] of jobs) {
  if (!fresh.has(name)) continue; const man = n.startsWith('rail-') ? rail : wild;
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', raw + name + '.mp3', '-af', kind === 'loop' ? 'highpass=f=30' : n === 'thunder' || n === 'rumble' ? 'highpass=f=22' : n.startsWith('rail-') ? 'highpass=f=32' : kind === 'call' ? 'highpass=f=180' : 'highpass=f=50', '-f', 'f32le', '-ac', '2', '-ar', SR, '-'], { maxBuffer: 1 << 28 }), x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), N = x.length / 2, H = 441, M = Math.floor(N / H), e = new Float32Array(M); let peak = 0, sq = 0;
  for (let i = 0; i < M; i++) { let s = 0; for (let q = i * H * 2; q < (i + 1) * H * 2; q++) { s += x[q] * x[q]; peak = Math.max(peak, Math.abs(x[q])); } e[i] = Math.sqrt(s / H / 2); sq += s; } const top = Math.max(...e), rms = Math.sqrt(sq / x.length); let a = 0, z = M, g = kind === 'loop' ? Math.min(0.1 / rms, 0.95 / peak) : 0.8 / peak; const o = { kind };
  if (kind === 'call') { while (a < M && e[a] < top * 0.03) a++; while (z > a && e[z - 1] < top * 0.012) z--; a = Math.max(0, a - 3); z = Math.min(M, z + 8); }
  if (kind === 'steps') { const on = []; const s = e.map((_, i) => { let m = 0; for (let k = -4; k <= 4; k++) m += e[i + k] || 0; return m / 9; }), mx = Math.max(...s); for (let i = 5; i < M - 40; i++) { let best = true; for (let k = -22; k <= 22; k++) if ((s[i + k] || 0) > s[i]) best = false; if (best && s[i] > mx * 0.22) { let q = i; while (q > i - 18 && q > 0 && s[q] > s[i] * 0.22) q--; on.push(+(q / 100).toFixed(2)); } } o.at = on.filter((v, i) => !i || v - on[i - 1] > 0.3); }
  const y = new Float32Array(x.subarray(a * H * 2, z * H * 2)); const L = y.length / 2, fade = kind === 'loop' ? 0 : 700; for (let i = 0; i < L; i++) { const f = fade ? Math.min(1, i / 200, (L - i) / (fade * 4)) : 1; y[i * 2] *= g * f; y[i * 2 + 1] *= g * f; }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', SR, '-i', '-', '-c:a', 'libmp3lame', '-b:a', kind === 'loop' ? '128k' : '112k', root + name + '.mp3'], { input: Buffer.from(y.buffer) }); o.s = +(L / SR).toFixed(2); const list = (man[n] ||= { kind, files: [] }).files, was = list.findIndex(f => f.f === name), put = { f: name, s: o.s, ...(o.at ? { at: o.at } : {}) }; if (was < 0) list.push(put); else list[was] = put;
}
writeFileSync(root + 'sounds.json', JSON.stringify(wild, null, 1)); writeFileSync(root + 'railway.json', JSON.stringify(rail, null, 1)); console.log('credits spent', spent); const man = { ...wild, ...rail }; for (const n in man) console.log(n.padEnd(12), man[n].files.map(f => f.s + (f.at ? ' steps ' + f.at.join(' ') : '')).join(' | '));
