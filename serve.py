#!/usr/bin/env python3
"""Serve the game on http://127.0.0.1:5173 and tell the browser never to cache it,
so a reload always picks up the latest files.  Run:  python3 serve.py

It can write exactly one file: src/anim/sprint.json, when the motion lab presses "Save to game".
Only a page served from here can do it (the Host, the Origin and a token handed out with the file must all match),
and only with whole numbers inside the limits written in src/anim/tune.js.

It can also, optionally, let a language model help the people of the City think (POST /mind). That is off unless
ANTHROPIC_API_KEY is set, either in the environment this server was started from:
    export ANTHROPIC_API_KEY=...   then   python3 serve.py
or in a file named .env next to this one, holding the line  ANTHROPIC_API_KEY=...  (the environment wins if both are set).
.env must be a plain file (not a link), owned by you; if other users could read it, it is made private (chmod 600).
Prefer .env to export: a key exported in the shell stays visible to `ps eww` for this user even after it is
taken out of os.environ. The key is kept in this process only: it is taken out of os.environ, never logged, and never sent to the page.
The browser gets only game files: the right Host, a known file type, inside the game folder or its assets, never a
dot-name, never a link or second name for .env, never a folder listing, never tests or server code.
The same Host, Origin and token checks apply, every request is checked against a fixed shape, and calls are capped
per minute and per session (MIND_RPM, MIND_CAP). MIND_MODEL picks the model (default claude-sonnet-5-5).

It also keeps what the Watchers have learned about how Iris fights (GET and POST /hall), in one file it owns:
save/hall.json (HALL_FILE to move it; delete it, or press X twice in the game's field notes, to forget). The page can
only send a finished fight's summary (numbers and fixed words), the game's own proposal for the next playbook and its
opponent-model counts, or ask for a reset; with its own token and the same Host and Origin checks. Every field is
checked against fixed bounds (the playbook's are read from src/mind/playbook.js), the saved playbook only ever moves
part of the way toward a proposal and no tactic may outweigh the rest by more than a fixed factor, a reset starts a new
epoch and a lesson from an older epoch is refused (409), so a late reply can never undo a reset, the file is written whole or not at all and never grows past HALL_MAX, and writes
are capped per minute (HALL_WPM). With a key, and the model switched on in the game, the server may ask the model to
coach (COACH_MODEL, default MIND_MODEL): at most COACH_RPM a minute, COACH_CAP a session, one at a time, never sooner
than COACH_GAP seconds after the last. Its answer is checked against the same bounds; anything else is ignored.
The save is never served as a file: save/ is not a game folder."""
import fcntl, stat, urllib.parse, http.server, functools, os, json, re, hashlib, secrets, threading, tempfile, time, collections, urllib.request, urllib.error

PORT = int(os.environ.get('PORT', 5173))
here = os.path.dirname(os.path.abspath(__file__))

ENV_KEYS = ('ANTHROPIC_API_KEY', 'MIND_MODEL', 'MIND_RPM', 'MIND_CAP', 'MIND_TIMEOUT', 'COACH_MODEL', 'COACH_RPM', 'COACH_CAP',
            'COACH_TIMEOUT', 'COACH_GAP', 'HALL_WPM')
ENV_MAX = 64 * 1024
ENV_LINE = re.compile(r'(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=\s*(.*)')
def load_env(path):
    """Read KEY=value lines from a .env file. Returns (settings, note). Nothing is put in os.environ, nothing is printed.
    Only a small regular file owned by this user is read; if others can read it, it is made private (chmod 600)."""
    try:
        st = os.lstat(path)
    except OSError:
        return {}, None
    if not stat.S_ISREG(st.st_mode):
        return {}, path + ' is not a plain file, so it was not read.'
    if st.st_size > ENV_MAX:
        return {}, path + ' is too big to be a settings file, so it was not read.'
    if st.st_uid != os.getuid():
        return {}, path + ' belongs to another user, so it was not read.'
    note = None
    if st.st_mode & 0o077:
        try:
            os.chmod(path, 0o600)
            note = path + ' could be read by other users; it is now private to you (chmod 600).'
        except OSError:
            return {}, path + ' can be read by other users and could not be made private, so it was not read.'
    try:
        fd = os.open(path, os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0))
        with os.fdopen(fd, 'rb') as f:
            text = f.read(ENV_MAX + 1).decode('utf-8-sig')
    except (OSError, ValueError):
        return {}, path + ' could not be read as text, so it was not used.'
    found = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        m = ENV_LINE.fullmatch(line)
        if not m or m.group(1) not in ENV_KEYS:
            continue
        value = m.group(2).strip()
        if value[:1] in ('"', "'"):
            close = value.find(value[0], 1)
            if close < 0 or value[close + 1:].strip()[:1] not in ('', '#'):
                continue                           # an unclosed quote or junk after it: skip the line, do not guess
            value = value[1:close]
        else:
            value = value.split('#', 1)[0].strip()
        if value and not re.search(r'[\s\x00-\x1f]', value):
            found[m.group(1)] = value              # the last one wins, as in other .env readers
    return found, note

ENV_FILE = os.environ.get('MIND_ENV_FILE') or os.path.join(here, '.env')
DOTENV, ENV_NOTE = load_env(ENV_FILE)
def setting(name, default=None):
    """The environment wins over .env."""
    return os.environ.get(name) or DOTENV.get(name) or default
# The key lives only in this variable. It is taken out of os.environ so nothing started later could inherit it.
KEY = [os.environ.pop('ANTHROPIC_API_KEY', '') or DOTENV.pop('ANTHROPIC_API_KEY', '')]
TUNE_PATH = '/src/anim/sprint.json'
TUNE_FILE = os.path.join(here, 'src', 'anim', 'sprint.json')
PREV_FILE = os.path.join(here, 'src', 'anim', 'sprint.prev.json')
TOKEN = secrets.token_hex(16)
MIND_TOKEN = secrets.token_hex(16)       # its own token: being able to ask /mind never lets a page save the sprint file
HOSTS = {f'127.0.0.1:{PORT}', f'localhost:{PORT}'}
def same(given, token):
    return secrets.compare_digest((given or '').encode('utf-8', 'surrogateescape'), token.encode())
ORIGINS = {f'http://{h}' for h in HOSTS}
lock = threading.Lock()


def limits():
    # One list of limits for the game and the server: read it from tune.js.
    src = open(os.path.join(here, 'src', 'anim', 'tune.js')).read()
    block = src[src.index('export const LIMITS'):]
    block = block[:block.index('};')]
    return {k: tuple(int(x) for x in v) for k, *v in re.findall(r'(\w+):\s*\[(-?\d+),\s*(-?\d+),\s*(\d+),\s*(-?\d+)\]', block)}


def problems(o):
    lim = limits()
    if not isinstance(o, dict):
        return ['not an object']
    out = []
    if o.get('version') != 1 or isinstance(o.get('version'), bool):
        out.append('version must be 1')
    for k in o:
        if k != 'version' and k not in lim:
            out.append('unknown setting ' + k)
    for k, (lo, hi, step, _) in lim.items():
        v = o.get(k)
        if not isinstance(v, int) or isinstance(v, bool):
            out.append(k + ' must be a whole number')
        elif not lo <= v <= hi:
            out.append(f'{k} must be between {lo} and {hi}')
        elif (v - lo) % step:
            out.append(f'{k} must move in steps of {step}')
    return out


def no_repeats(pairs):
    keys = [k for k, _ in pairs]
    if len(keys) != len(set(keys)):
        raise ValueError('a setting appears twice')
    return dict(pairs)


# ---------- what the browser may fetch ----------

SERVE_EXT = {'.html', '.js', '.css', '.json', '.glb', '.gltf', '.bin', '.fbx', '.hdr', '.jpg', '.jpeg', '.png',
             '.webp', '.ktx2', '.ogg', '.mp3', '.wav', '.woff', '.woff2', '.svg', '.ico'}
NOT_SERVED = ('tests', 'save')                      # top-level folders the game never loads (save/: read it through /hall)
ROOTS = tuple(sorted({os.path.realpath(here), os.path.realpath(os.path.join(here, 'assets'))}))
def file_id(path):
    try:
        st = os.stat(path)
        return (st.st_dev, st.st_ino)
    except OSError:
        return None
# The key file as it was at startup is remembered, so a second name for it stays refused even after .env is replaced.
SECRET_IDS = {i for i in (file_id(ENV_FILE), file_id(os.path.join(here, '.env'))) if i}
def secret_ids():
    # Every inode ever seen at the .env path stays refused for the life of the server, whatever names it gets later.
    SECRET_IDS.update(i for i in (file_id(ENV_FILE), file_id(os.path.join(here, '.env'))) if i)
    return SECRET_IDS

def inside(real):
    root = next((r for r in ROOTS if real == r or real.startswith(r + os.sep)), None)
    return root is not None and not any(part.startswith('.') for part in os.path.relpath(real, root).split(os.sep))

def open_served(url, fs):
    """Open the file behind this URL if the browser may have it, else None. The file is opened once and every check
    is made on what was actually opened, so swapping a link in between cannot change what is sent."""
    path = urllib.parse.unquote(url.split('?', 1)[0].split('#', 1)[0])
    parts = [p for p in re.split(r'[/\\]+', path) if p]
    if any(p.startswith('.') for p in parts) or (parts and parts[0].lower() in NOT_SERVED):
        return None
    if path.endswith('/') or not parts:
        fs = os.path.join(fs, 'index.html')         # a folder is served only through its index.html, never listed
    if os.path.splitext(fs)[1].lower() not in SERVE_EXT:
        return None
    try:
        real = os.path.realpath(fs)
        if not inside(real) or os.path.splitext(real)[1].lower() not in SERVE_EXT:
            return None
        fd = os.open(real, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except (OSError, ValueError):
        return None
    try:
        st = os.fstat(fd)
        opened = fcntl.fcntl(fd, fcntl.F_GETPATH, b'\0' * 1024).split(b'\0', 1)[0].decode() if hasattr(fcntl, 'F_GETPATH') else real
        if (stat.S_ISREG(st.st_mode) and st.st_nlink == 1 and (st.st_dev, st.st_ino) not in secret_ids()
                and inside(os.path.realpath(opened))):
            return os.fdopen(fd, 'rb'), st
    except (OSError, ValueError):
        pass
    os.close(fd)
    return None


# ---------- the optional model, for /mind ----------

MIND_MODEL = setting('MIND_MODEL', 'claude-sonnet-5-5')
MIND_RPM = int(setting('MIND_RPM', 20))           # calls a minute
MIND_CAP = int(setting('MIND_CAP', 300))          # calls for the life of this server
MIND_TIMEOUT = float(setting('MIND_TIMEOUT', 6))  # seconds; the game has long since used its own answer by then
mind_lock = threading.Lock()
mind_calls = collections.deque()
mind_total = [0]
mind_slots = threading.BoundedSemaphore(2)

# Everything a request may contain. The prompt is built here from these facts; the page cannot send a prompt.
PERSONAS = {'kind', 'greedy', 'hot-tempered', 'timid'}
HOLDS = {'', 'comfort', 'fear', 'someone', 'pride'}
STATES = {'asleep', 'awake', 'dazed', 'stand-in'}
DAYPARTS = {'morning', 'lunch', 'afternoon', 'evening'}
# The names the player reads, from the game's own table (src/names.js), so a rename there reaches the prompts too.
with open(os.path.join(here, 'src', 'names.js'), encoding='utf-8') as _f:
    NAMES = dict(re.findall(r"(\w+): '([^']*)'", _f.read()[:4000]))
AI, WATCHER, CITY = NAMES['control'], NAMES['watcher'], NAMES['city']
STAND_IN = f'a stand-in made by {AI}, hollow'
SITUATIONS = {'small talk', 'ready to leave', 'just told the town is not real', STAND_IN}
# The cast was renamed twice (Wren, then Iris; Tally, then Lethe, then Control; a Guard, then a Shade, then a Watcher):
# a page from before then still sends the old words, and they are put into the current ones.
OLD_SAYS = {'a stand-in made by Tally, hollow': STAND_IN, 'a stand-in made by Lethe, hollow': STAND_IN, 'Wren': 'Iris',
            'a Guard': f'a {WATCHER}', 'a Shade': f'a {WATCHER}',
            'a Guard vaulting a car': f'a {WATCHER} vaulting a car', 'a Shade vaulting a car': f'a {WATCHER} vaulting a car'}
NAME = re.compile(r'^[A-Z][a-z]{1,15}$')          # one capitalised word: a name can carry no instructions
# Memories arrive as fixed tokens and are put into words here, never as text from the page.
WHAT_SAYS = {'shot': 'a gunshot', 'fight': 'a fight in the street', 'crash': 'someone thrown into a car', 'alarm': 'a car alarm',
             'theft': 'a pickpocket at work', 'flee': 'someone running away', 'wake': 'someone waking up', 'vault': 'someone vaulting a car',
             'guardvault': f'a {WATCHER} vaulting a car', 'wallrun': 'someone running up a wall', 'climb': 'someone climbing straight up a building',
             'leap': 'someone leaping across the street', 'bullet': 'someone moving faster than the eye', 'seen': 'someone walking past'}
HOWS = {'saw', 'heard', 'was told about'}
AGOS = {'just now', 'a while ago'}
WHOS = {'Iris', 'someone', f'a {WATCHER}', 'Wren', 'a Guard', 'a Shade'}
REACTIONS = {'watch', 'ignore', 'flee', 'investigate', 'report'}
GOALS = {'work', 'eat', 'play', 'home', 'chat', 'wander', 'use'}
EVENT_WORDS = {'a gunshot', 'a fight in the street', 'someone thrown into a car', 'a car alarm', 'a pickpocket', 'someone running away',
               'someone waking up', 'someone vaulting a car', f'a {WATCHER} vaulting a car', 'someone running up a wall',
               'someone climbing straight up a building', 'someone leaping across the street', 'someone moving faster than the eye'}
SAFE = re.compile(r"^[\w \.,;:'!?()\-\u2013\u2014\u2026\u00b7\"\u2019]*$")
HOLD_SAYS = {'comfort': 'comfort: everything is easy and free here', 'fear': 'fear: the unknown outside frightens them',
             'someone': 'someone: they are waiting for a person they love', 'pride': 'pride: they believe they are too sharp to be fooled', '': 'nothing in particular'}


def text_ok(v, n):
    return isinstance(v, str) and len(v) <= n and bool(SAFE.match(v))


def one_of(v, allowed):
    """Membership that cannot be tripped by a list or a dict where a string belongs."""
    return isinstance(v, str) and v in allowed


def memory_ok(m):
    return (isinstance(m, dict) and set(m) == {'what', 'who', 'how', 'ago'} and one_of(m['what'], WHAT_SAYS) and one_of(m['how'], HOWS)
            and one_of(m['ago'], AGOS) and isinstance(m['who'], str) and (m['who'] in WHOS or bool(NAME.match(m['who']))))


def mind_problems(o):
    if not isinstance(o, dict):
        return ['not an object']
    kind = o.get('kind')
    base = {'kind', 'name', 'persona', 'hold', 'state', 'rel', 'stage', 'phase', 'memories'}
    extra = {'talk': {'situation'}, 'react': {'event', 'allowed'}, 'plan': {'allowed'}}
    if not one_of(kind, extra):
        return ['kind must be talk, react or plan']
    out = ['unknown field ' + k for k in o if k not in base | extra[kind]]
    out += ['missing ' + k for k in base | extra[kind] if k not in o]
    if out:
        return out
    if not (isinstance(o['name'], str) and NAME.match(o['name'])):
        out.append('name')
    if not one_of(o['persona'], PERSONAS): out.append('persona')
    if not one_of(o['hold'], HOLDS): out.append('hold')
    if not one_of(o['state'], STATES): out.append('state')
    if not one_of(o['phase'], DAYPARTS): out.append('phase')
    for k, lo, hi in (('rel', -100, 100), ('stage', 0, 6)):
        if not isinstance(o[k], int) or isinstance(o[k], bool) or not lo <= o[k] <= hi:
            out.append(k)
    m = o['memories']
    if not isinstance(m, list) or len(m) > 3 or not all(memory_ok(x) for x in m):
        out.append('memories')
    if kind == 'talk':
        if not one_of(OLD_SAYS.get(o['situation'], o['situation']), SITUATIONS): out.append('situation')
    else:
        allowed = o['allowed']
        pool = REACTIONS if kind == 'react' else GOALS
        # Every entry is checked to be a known word before anything is hashed or compared.
        if not isinstance(allowed, list) or not 1 <= len(allowed) <= len(pool) or not all(one_of(a, pool) for a in allowed) or len(set(allowed)) != len(allowed):
            out.append('allowed')
        if kind == 'react':
            ev = o['event']
            if not isinstance(ev, str) or not one_of(ev.replace(', and it was Iris', '').replace(', and it was Wren', ''), EVENT_WORDS | {'a Guard vaulting a car', 'a Shade vaulting a car'}):
                out.append('event')
    return out


SYSTEM = f"""You give voice to one person in {CITY}, a sunlit town where it is always a lovely afternoon. Stay inside the town.
Rules you must keep:
- Never mention games, simulations, programs, code, models, AI, servers, waking or sleeping, or any place, person or thing outside the town. Never explain what the town really is, and never contradict that it is an ordinary town.
- You cannot change anything. You only pick from the options you are given, and say a line.
- People in state "asleep" and stand-ins speak in {AI}'s pleasant, flattened voice: content, incurious, a little repetitive, gently waving away anything odd. {AI} is the friendly assistant that organises everyone's day; they speak of it fondly.
- People in state "awake" or "dazed" are frightened and raw: short, plain sentences.
- Iris is the person in front of them; address her as "you". Use British spelling, no emoji, no stage directions, at most two short sentences and under 30 words."""


def mind_prompt(o):
    # Words from a page older than the rename are put into the new names before they reach the prompt.
    o = {**o, 'memories': [{**m, 'who': OLD_SAYS.get(m['who'], m['who'])} for m in o['memories']]}
    for k in ('situation', 'event'):
        if isinstance(o.get(k), str):
            o[k] = OLD_SAYS.get(o[k], o[k]).replace('a Guard vaulting', f'a {WATCHER} vaulting').replace('a Shade vaulting', f'a {WATCHER} vaulting').replace(', and it was Wren', ', and it was Iris')
    who = (f"{o['name']}: {o['persona']}, {o['state']}, feeling {o['rel']} towards Iris (-100 hostile, 100 devoted). "
           f"What keeps them content: {HOLD_SAYS[o['hold']]}. It is {o['phase']} in their day. Story stage {o['stage']} of 6.")
    said = [f"{m['how']} {WHAT_SAYS[m['what']]}{'' if m['who'] == 'someone' else ' (it was ' + m['who'] + ')'}, {m['ago']}" for m in o['memories']]
    mem = ('Recently they ' + '; '.join(said) + '.') if said else 'Nothing out of the ordinary has happened to them lately.'
    if o['kind'] == 'talk':
        ask = (f"Iris has just spoken to them ({o['situation']}). Write what they say back, in the voice their state calls for. "
               "If they are asleep, let what keeps them content show in passing.")
        schema = {'type': 'object', 'properties': {'line': {'type': 'string'}}, 'required': ['line'], 'additionalProperties': False}
    elif o['kind'] == 'react':
        ask = (f"They just saw {o['event']}. Choose how they react, from exactly these: {', '.join(o['allowed'])}. "
               "Also give a short muttered line, or an empty string.")
        schema = {'type': 'object', 'properties': {'action': {'type': 'string', 'enum': o['allowed']}, 'line': {'type': 'string'}},
                  'required': ['action', 'line'], 'additionalProperties': False}
    else:
        ask = (f"Plan the rest of their day as an ordered list of three to six goals, using only: {', '.join(o['allowed'])}. "
               "Add a few words on why.")
        schema = {'type': 'object', 'properties': {'goals': {'type': 'array', 'items': {'type': 'string', 'enum': o['allowed']}}, 'note': {'type': 'string'}},
                  'required': ['goals', 'note'], 'additionalProperties': False}
    return who + '\n' + mem + '\n' + ask, schema


# A request the model declines is re-run by the API on a fallback model it picks (server-side fallback), in the same call.
FALLBACK_BETA = 'server-side-fallback-2026-07-01'


def call_model(body, key, timeout):
    """One Messages API call. The official SDK if it is installed, plain HTTPS otherwise (this server needs nothing else).
    Returns (stop_reason, text of the first text block). A body with 'fallbacks' goes out with the fallback beta."""
    betas = [FALLBACK_BETA] if 'fallbacks' in body else []
    try:
        import anthropic
    except ImportError:
        anthropic = None
    if anthropic is not None:
        try:
            client = anthropic.Anthropic(api_key=key, timeout=timeout, max_retries=0)
            msg = client.beta.messages.create(betas=betas, **body) if betas else client.messages.create(**body)
            return msg.stop_reason, next((b.text for b in msg.content if b.type == 'text'), '')
        except (TypeError, AttributeError):
            pass                                  # an SDK too old for these fields: fall through to plain HTTPS
    headers = {'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21'}
    if betas:
        headers['anthropic-beta'] = ','.join(betas)
    req = urllib.request.Request('https://api.anthropic.com/v1/messages', data=json.dumps(body).encode(), method='POST', headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        msg = json.loads(r.read())
    return msg.get('stop_reason'), next((b.get('text', '') for b in msg.get('content', []) if b.get('type') == 'text'), '')


def mind_answer(o, raw):
    """Check what came back against what was asked. Anything else is dropped."""
    try:
        r = json.loads(raw)
    except (ValueError, TypeError):
        return None
    if not isinstance(r, dict):
        return None
    line = r.get('line', '')
    if not isinstance(line, str) or len(line) > 240:
        return None
    if o['kind'] == 'talk':
        return {'line': line.strip()} if line.strip() else None
    if o['kind'] == 'react':
        return {'action': r['action'], 'line': line.strip()} if r.get('action') in o['allowed'] else None
    g = r.get('goals')
    if isinstance(g, list) and 1 <= len(g) <= 6 and all(x in o['allowed'] for x in g):
        return {'goals': g}
    return None


def mind_budget():
    """True if a call may go out now. Calls a minute and calls for the session, both capped."""
    with mind_lock:
        now = time.monotonic()
        while mind_calls and now - mind_calls[0] > 60:
            mind_calls.popleft()
        if len(mind_calls) >= MIND_RPM or mind_total[0] >= MIND_CAP:
            return False
        mind_calls.append(now)
        mind_total[0] += 1
        return True


# ---------- what the Watchers have learned about Iris: /hall and save/hall.json ----------

def read_source(rel, start, end):
    """A block of one of the game's own source files, for the lists the game and this server must agree on."""
    with open(os.path.join(here, rel), encoding='utf-8') as f:
        src = f.read()
    block = src[src.index(start):]
    return block[:block.index(end)]

# The playbook's limits, its tactics, the opponent model's moves and the habit words: read from the game, so one list serves both.
BOUNDS = {k: (float(lo), float(hi), float(dflt)) for k, lo, hi, dflt in re.findall(
    r'(\w+):\s*\[(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\]', read_source('src/mind/playbook.js', 'export const BOUNDS', '};'))}
TACTICS = [k[2:] for k in BOUNDS if k.startswith('w_')]
MELEE = re.findall(r"'(\w+)'", read_source('src/mind/playbook.js', 'export const MELEE', ';'))
BALANCE = float(re.search(r'BALANCE = (\d+(?:\.\d+)?)', read_source('src/mind/playbook.js', 'export const BALANCE', ';')).group(1))
HABITS = re.findall(r"'([a-z-]+)'", read_source('src/mind/playbook.js', 'export const HABITS', ';'))
ACTIONS = re.findall(r"'(\w+)'", read_source('src/mind/wren.js', 'export const ACTIONS', ';'))
ROW_KEY = re.compile(r'^[cmf]\|[nwt]\|(' + '|'.join(ACTIONS) + r')\|[hl]$')
MAX_ROWS, ROW_CAP = 3 * 3 * len(ACTIONS) * 2, 400
SUMMARY_NUMS = {'fight': (0, 1e6, True), 'secs': (0, 600, False), 'guards': (0, 20, True), 'beaten': (0, 20, True),
                'dmgTaken': (0, 1000, False), 'dmgDealt': (0, 5000, False), 'thrown': (0, 500, True), 'landed': (0, 500, True), 'firstHit': (-1, 600, False),
                'parryHeld': (0, 600, False), 'parryFollow': (0, 200, True)}
SUMMARY_HABITS = ('early', 'late', 'left', 'right', 'back', 'counter', 'kickMid', 'focusLow')
COACHES = ('model', 'local', 'none')

HALL_FILE = os.environ.get('HALL_FILE') or os.path.join(here, 'save', 'hall.json')
HALL_MAX = 48 * 1024                              # bytes: the whole space of the model and the playbook fits in well under this
HALL_BODY = 32 * 1024
HALL_TOKEN = secrets.token_hex(16)               # its own token: a page that can save lessons cannot ask /mind, and back
HALL_WPM = int(setting('HALL_WPM', 20))          # writes a minute
COACH_MODEL = setting('COACH_MODEL', MIND_MODEL)
COACH_RPM = int(setting('COACH_RPM', 3))         # coaching calls a minute
COACH_CAP = int(setting('COACH_CAP', 60))        # coaching calls for the life of this server
COACH_GAP = float(setting('COACH_GAP', 15))      # seconds between two coaching calls, at least: one a fight, not one a click
COACH_TIMEOUT = float(setting('COACH_TIMEOUT', 40))
hall_lock = threading.Lock()
hall_writes = collections.deque()
coach_lock = threading.Lock()
coach_calls = collections.deque()
coach_total = [0]
coach_last = [-1e9]
coach_slot = threading.BoundedSemaphore(1)


def number(v, lo, hi, whole=False):
    """A real number (never a bool, never NaN or infinity) inside [lo, hi]; whole numbers only if asked."""
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return False
    if whole and not isinstance(v, int):
        return False
    return v == v and lo <= v <= hi


def playbook_ok(o):
    return isinstance(o, dict) and set(o) == set(BOUNDS) and all(number(o[k], BOUNDS[k][0], BOUNDS[k][1]) for k in BOUNDS)


def wren_ok(o):
    if not isinstance(o, dict) or set(o) != {'rows', 'n'} or not number(o['n'], 0, 1e6, True):
        return False
    rows = o['rows']
    return (isinstance(rows, dict) and len(rows) <= MAX_ROWS and all(
        isinstance(k, str) and ROW_KEY.match(k) and isinstance(r, list) and len(r) == len(ACTIONS) and all(number(x, 0, ROW_CAP) for x in r)
        for k, r in rows.items()))


def summary_problems(s):
    if not isinstance(s, dict):
        return ['summary']
    want = set(SUMMARY_NUMS) | {'wrenDown', 'shift', 'tactics', 'wren', 'habits'}
    out = ['summary.' + k for k in s if k not in want] + ['summary missing ' + k for k in want if k not in s]
    if out:
        return out
    out += ['summary.' + k for k, (lo, hi, whole) in SUMMARY_NUMS.items() if not number(s[k], lo, hi, whole)]
    for k in ('wrenDown', 'shift'):
        if not isinstance(s[k], bool):
            out.append('summary.' + k)
    t = s['tactics']
    if not (isinstance(t, dict) and set(t) == set(TACTICS) and all(
            isinstance(v, dict) and set(v) == {'uses', 'hits', 'punished'} and all(number(x, 0, 200, True) for x in v.values()) for v in t.values())):
        out.append('summary.tactics')
    w = s['wren']
    if not (isinstance(w, dict) and set(w) == set(ACTIONS) and all(number(x, 0, 500, True) for x in w.values())):
        out.append('summary.wren')
    h = s['habits']
    if not (isinstance(h, dict) and set(h) == set(SUMMARY_HABITS) and all(number(x, 0, 1) for x in h.values())):
        out.append('summary.habits')
    return out


def hall_problems(o):
    """What is wrong with a request to /hall, as a list of field names (never echoing what was sent)."""
    if not isinstance(o, dict):
        return ['not an object']
    kind = o.get('kind')
    if not one_of(kind, {'learn', 'reset'}):
        return ['kind must be learn or reset']
    if kind == 'reset':
        return [] if set(o) == {'kind'} else ['a reset carries nothing else']
    want = {'kind', 'epoch', 'coach', 'summary', 'proposal', 'wren'}
    out = ['unknown field ' + k for k in o if k not in want] + ['missing ' + k for k in want if k not in o]
    if out:
        return out
    if not one_of(o['coach'], {'model', 'local'}):
        out.append('coach')
    if not number(o['epoch'], 0, 1e9, True):
        out.append('epoch')
    out += summary_problems(o['summary'])
    if not playbook_ok(o['proposal']):
        out.append('proposal')
    if not wren_ok(o['wren']):
        out.append('wren')
    return out


def hall_default():
    return {'version': 2, 'epoch': 0, 'fights': 0, 'playbook': {k: b[2] for k, b in BOUNDS.items()}, 'wren': {'rows': {}, 'n': 0},
            'habits': [], 'coach': 'none', 'focus': '', 'updated': 0}


def hall_ok(o):
    return (isinstance(o, dict) and set(o) == set(hall_default()) and type(o['version']) is int and o['version'] == 2
            and number(o['epoch'], 0, 1e9, True) and number(o['fights'], 0, 1e7, True)
            and playbook_ok(o['playbook']) and wren_ok(o['wren']) and isinstance(o['habits'], list) and len(o['habits']) <= 4
            and all(one_of(h, set(HABITS)) for h in o['habits']) and one_of(o['coach'], set(COACHES))
            and (o['focus'] == '' or one_of(o['focus'], set(TACTICS))) and number(o['updated'], 0, 1e11, True))


def hall_load():
    """The saved state, or a fresh one if there is none, or if what is there is not exactly what this server writes.
    A save folder or file that is a link is not followed: a fresh start, the same as hall_write refusing it."""
    if os.path.islink(os.path.dirname(HALL_FILE)) or os.path.islink(HALL_FILE):
        return hall_default()
    try:
        fd = os.open(HALL_FILE, os.O_RDONLY | os.O_NOFOLLOW | getattr(os, 'O_NONBLOCK', 0))
    except OSError:
        return hall_default()
    try:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_size > HALL_MAX:
            return hall_default()
        with os.fdopen(fd, 'rb') as f:
            fd = None
            o = json.loads(f.read(HALL_MAX + 1), object_pairs_hook=no_repeats, parse_constant=lambda c: (_ for _ in ()).throw(ValueError(c)))
        return o if hall_ok(o) else hall_default()
    except (OSError, ValueError, RecursionError):
        return hall_default()
    finally:
        if fd is not None:
            os.close(fd)


def hall_write(o):
    """Whole or not at all: a private temporary file in the save folder, flushed, then moved over the old one.
    Refuses anything that is not a state this server would write, anything too big, and a save folder that is a link."""
    if not hall_ok(o):
        raise ValueError('not a hall state')
    data = (json.dumps(o, separators=(',', ':'), sort_keys=True) + '\n').encode()
    if len(data) > HALL_MAX:
        raise ValueError('too big')
    folder = os.path.dirname(HALL_FILE)
    os.makedirs(folder, mode=0o700, exist_ok=True)
    if os.path.islink(folder) or os.path.islink(HALL_FILE):
        raise ValueError('the save is a link')
    os.chmod(folder, 0o700)                        # private even if the folder was made by hand
    fd, tmp = tempfile.mkstemp(dir=folder, prefix='.hall-', suffix='.json')
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, HALL_FILE)
    except OSError:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def hall_blend(old, target, shift=False):
    """The same rule as playbook.js blend(): part of the way to the target, never more than 15% of a range in one step
    (60% of the way and 30% of a range for a few lessons after her style changes), then balanced (see balance)."""
    rate, frac = (0.6, 0.3) if shift else (0.35, 0.15)
    out = {}
    for k, (lo, hi, _) in BOUNDS.items():
        step = (hi - lo) * frac
        d = max(-step, min(step, (target[k] - old[k]) * rate))
        out[k] = round(min(hi, max(lo, old[k] + d)), 3)
    return balance(out)


def balance(pb):
    """The same rule as playbook.js balance(): no fighting tactic may weigh more than BALANCE times the median of them all,
    so one answer cannot take over while the others sit at their defaults."""
    ws = sorted(pb['w_' + t] for t in MELEE)
    mid = (ws[len(ws) // 2 - 1] + ws[len(ws) // 2]) / 2 if len(ws) % 2 == 0 else ws[len(ws) // 2]
    out = dict(pb)
    for t in MELEE:
        k = 'w_' + t
        out[k] = round(max(BOUNDS[k][0], min(out[k], mid * BALANCE)), 3)
    return out


def write_budget():
    with hall_lock:
        now = time.monotonic()
        while hall_writes and now - hall_writes[0] > 60:
            hall_writes.popleft()
        if len(hall_writes) >= HALL_WPM:
            return False
        hall_writes.append(now)
        return True


def coach_budget():
    """True if a coaching call may go out now: per minute, per session, and not too soon after the last."""
    with coach_lock:
        now = time.monotonic()
        while coach_calls and now - coach_calls[0] > 60:
            coach_calls.popleft()
        if len(coach_calls) >= COACH_RPM or coach_total[0] >= COACH_CAP or now - coach_last[0] < COACH_GAP:
            return False
        coach_calls.append(now)
        coach_total[0] += 1
        coach_last[0] = now
        return True


TACTIC_SAYS = {
    'press': 'plain pressure: a burst of two or three blows', 'feint': 'a slow load-up cut short when she commits, then the answer to her next move',
    'delay': 'a load-up held past her reaction, then a blow that follows her', 'read': 'drifting to the side she usually dodges to while loading a blow',
    'space': 'hovering at the edge of her kick and stop-hitting it with a quick jab', 'parry': 'crossing the arms so her light strike is turned back (a kick breaks it)',
    'flank': 'circling to her blind side before attacking', 'pincer': f'two {WATCHER}s on opposite sides, the second blow timed one dodge after the first',
    'shell': 'guarding up through her flurry and countering through it', 'wait': 'spreading out of reach while her slow-time Focus runs',
    'call': 'a Caller summoning help while she is busy', 'lead': f'armed {WATCHER}s aiming where she is going'}
PARAM_SAYS = {'feintCut': 'fraction of the load-up after which an unanswered feint is dropped', 'delayHold': 'extra seconds a delayed blow is held',
              'spaceDist': f'distance a spacing {WATCHER} hovers at (her kick reaches about 67)', 'pincerGap': 'seconds between the two blows of a pincer (a dodge protects her for 0.34)',
              'aggression': f'how soon {WATCHER}s come again; above 1.25 two may swing at once', 'lead': f'how far ahead an armed {WATCHER} aims, as a fraction of the bolt flight'}
HABIT_SAYS = {'early': 'dodges while a blow is still loading (before its glint)', 'late': 'dodges on the glint', 'left': 'dodges to her left',
              'right': 'dodges to her right', 'back': 'steps back', 'counter': 'strikes into the glint', 'kickMid': 'share of her attacks that are kicks from mid range',
              'focusLow': 'uses slow-time Focus when hurt'}
COACH_SYSTEM = f"""You coach the {WATCHER}s in a real-time martial-arts action game. The player character is Iris. After each fight you get the numbers
from it and the {WATCHER}s' current playbook, and you return the next playbook target: a weight for each tactic and a few timing numbers.
The game moves the real playbook only part of the way toward your target, so give the target you believe in.
Aims, in order: the fights must stay readable and fair (every tactic has a visible tell, and a player who changes style must be able to win);
the {WATCHER}s should counter the habits this player shows, favour tactics that landed blows and drop ones she punished; keep some variety:
never push every weight to its maximum. Stay inside the stated ranges. Also name up to four of her habits from the list, and the one tactic
you most want tried next."""


def coach_prompt(o, current):
    s = o['summary']
    lines = [f"Fight {s['fight']}: {s['secs']} seconds against {s['guards']} {WATCHER}s; she beat {s['beaten']}; "
             f"she was {'knocked out' if s['wrenDown'] else 'still standing'}. She took {s['dmgTaken']} damage and dealt {s['dmgDealt']}; "
             f"she threw {s['thrown']} attacks and landed {s['landed']}; the {WATCHER}s' first hit came at "
             f"{'never' if s['firstHit'] < 0 else str(s['firstHit']) + ' s'}.", 'Her moves this fight: ' + ', '.join(f'{a} {s["wren"][a]}' for a in ACTIONS) + '.',
             'Her habits this fight (0 to 1): ' + '; '.join(f'{HABIT_SAYS[k]}: {s["habits"][k]}' for k in SUMMARY_HABITS) + '.',
             f"While a {WATCHER} held a parry the others waited (no new blow may start) for {s['parryHeld']} {WATCHER}-seconds in all, "
             f"and {s['parryFollow']} blows readied behind her meanwhile landed when it ended: a parry is worth it only if it pays for that wait.",
             'Tactics this fight (uses, blows that landed or parries that worked, times she punished it):']
    lines += [f"- {t} ({TACTIC_SAYS[t]}): {s['tactics'][t]['uses']}, {s['tactics'][t]['hits']}, {s['tactics'][t]['punished']}" for t in TACTICS]
    lines.append('Current playbook and ranges:')
    lines += [f"- w_{t}: {current['w_' + t]} (range {BOUNDS['w_' + t][0]} to {BOUNDS['w_' + t][1]})" for t in TACTICS]
    lines += [f"- {k}: {current[k]} (range {BOUNDS[k][0]} to {BOUNDS[k][1]}; {PARAM_SAYS[k]})" for k in BOUNDS if not k.startswith('w_')]
    lines.append('The rules the game would apply on its own propose: ' + ', '.join(f'{k} {o["proposal"][k]}' for k in BOUNDS) + '.')
    lines.append('Habit words you may use: ' + ', '.join(HABITS) + '.')
    schema = {'type': 'object', 'additionalProperties': False, 'required': ['playbook', 'habits', 'focus'], 'properties': {
        'playbook': {'type': 'object', 'additionalProperties': False, 'required': list(BOUNDS), 'properties': {k: {'type': 'number'} for k in BOUNDS}},
        'habits': {'type': 'array', 'items': {'type': 'string', 'enum': HABITS}},
        'focus': {'type': 'string', 'enum': TACTICS}}}
    return '\n'.join(lines), schema


def coach_answer(raw):
    """The model's lesson, if every number is inside its range and every word is a known one; else None."""
    try:
        r = json.loads(raw, parse_constant=lambda c: (_ for _ in ()).throw(ValueError(c)))
    except (ValueError, TypeError, RecursionError):
        return None
    if not isinstance(r, dict) or set(r) != {'playbook', 'habits', 'focus'} or not playbook_ok(r['playbook']):
        return None
    h = r['habits']
    if not isinstance(h, list) or len(h) > 4 or not all(one_of(x, set(HABITS)) for x in h) or len(set(h)) != len(h):
        return None
    if not one_of(r['focus'], set(TACTICS)):
        return None
    return r


def ask_coach(o, current):
    """Ask the model for a lesson, within the coaching caps. None if it is not asked, fails, refuses or answers out of bounds."""
    key = KEY[0]
    if not key or o['coach'] != 'model' or not coach_slot.acquire(blocking=False):
        return None
    try:
        if not coach_budget():
            return None
        user, schema = coach_prompt(o, current)
        body = {'model': COACH_MODEL, 'max_tokens': 8000, 'system': COACH_SYSTEM, 'messages': [{'role': 'user', 'content': user}],
                'output_config': {'effort': 'medium', 'format': {'type': 'json_schema', 'schema': schema}}, 'fallbacks': 'default'}
        stop, text = call_model(body, key, COACH_TIMEOUT)
    except Exception:                              # timeouts, network, the API saying no: the game's own rules stand
        return None
    finally:
        coach_slot.release()
    return None if stop == 'refusal' else coach_answer(text)


def etag(b):
    return '"' + hashlib.sha256(b).hexdigest()[:32] + '"'


class Handler(http.server.SimpleHTTPRequestHandler):
    timeout = 5            # a body that never finishes arriving is dropped, and its thread freed
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        if self.path.split('?')[0] == TUNE_PATH and self.command in ('GET', 'HEAD'):
            # Readable only by pages from this server: a page elsewhere cannot see response headers.
            got = open_served(TUNE_PATH, TUNE_FILE)    # the same rules as the file itself: never a hash of anything else
            if got:
                with got[0] as f:
                    self.send_header('ETag', etag(f.read()))
            self.send_header('X-Sprint-Token', TOKEN)
        if getattr(self, 'mind_token', False):
            self.send_header('X-Mind-Token', MIND_TOKEN)
            self.mind_token = False
        if getattr(self, 'hall_token', False):
            self.send_header('X-Hall-Token', HALL_TOKEN)
            self.hall_token = False
        super().end_headers()

    def log_message(self, *a):
        pass

    def send_head(self):
        # Only this page's own files (see open_served). Python's own file serving is not used at all.
        if self.headers.get('Host') not in HOSTS:
            self.send_error(403)
            return None
        path = self.path.split('?', 1)[0].split('#', 1)[0]
        fs = self.translate_path(self.path)
        if not path.endswith('/') and os.path.isdir(fs) and not os.path.islink(fs):
            self.send_response(301)
            self.send_header('Location', path + '/')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return None
        got = open_served(self.path, fs)
        if not got:
            self.send_error(404)
            return None
        f, st = got
        self.send_response(200)
        self.send_header('Content-Type', self.guess_type(path if not path.endswith('/') else 'index.html'))
        self.send_header('Content-Length', str(st.st_size))
        self.send_header('Last-Modified', self.date_time_string(st.st_mtime))
        self.end_headers()
        return f

    def list_directory(self, path):
        self.send_error(404)
        return None

    def reply(self, code, obj, tag=None):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(b)))
        if tag:
            self.send_header('ETag', tag)
        self.end_headers()
        self.wfile.write(b)

    def do_PUT(self):
        if self.path != TUNE_PATH:
            return self.reply(405, {'error': 'Only the sprint settings can be saved.'})
        if self.headers.get('Host') not in HOSTS or self.headers.get('Origin') not in ORIGINS:
            return self.reply(403, {'error': 'Save from the motion lab on this computer.'})
        if not same(self.headers.get('X-Sprint-Token'), TOKEN):
            return self.reply(403, {'error': 'The game server was restarted. Reload the lab and save again.'})
        if self.headers.get('Transfer-Encoding') or (self.headers.get('Content-Type') or '').split(';')[0].strip() != 'application/json':
            return self.reply(415, {'error': 'Expected JSON.'})
        try:
            n = int(self.headers.get('Content-Length', ''))
        except ValueError:
            return self.reply(411, {'error': 'Missing length.'})
        if not 0 < n <= 2048:
            return self.reply(413, {'error': 'Too large.'})
        try:
            o = json.loads(self.rfile.read(n), object_pairs_hook=no_repeats,
                           parse_constant=lambda c: (_ for _ in ()).throw(ValueError(c)))
        except ValueError as e:
            return self.reply(400, {'error': 'Not valid JSON: ' + str(e)})
        bad = problems(o)
        if bad:
            return self.reply(422, {'error': 'Not saved.', 'problems': bad})
        with lock:
            try:
                old = open(TUNE_FILE, 'rb').read()
            except OSError:
                old = b''
            if self.headers.get('If-Match') != etag(old):
                return self.reply(412, {'error': 'The game settings changed in another window.'}, etag(old))
            keys = ['version'] + list(limits())
            new = (json.dumps({k: o[k] for k in keys}, indent=2) + '\n').encode()
            fd, tmp = tempfile.mkstemp(dir=os.path.dirname(TUNE_FILE), prefix='.sprint-', suffix='.json')
            try:
                with os.fdopen(fd, 'wb') as f:
                    f.write(new)
                    f.flush()
                    os.fsync(f.fileno())
                if old:
                    with open(PREV_FILE, 'wb') as f:
                        f.write(old)
                os.replace(tmp, TUNE_FILE)
            except OSError as e:
                try:
                    os.unlink(tmp)
                except OSError:
                    pass
                return self.reply(500, {'error': 'Could not write the file: ' + e.strerror})
        return self.reply(200, json.loads(new), etag(new))

    def do_GET(self):
        if self.path.split('?')[0] == '/hall':
            # What the Watchers have learned, and the token the page must send to add to it. Same-origin pages only can read it.
            if self.headers.get('Host') not in HOSTS:
                return self.reply(403, {'ok': False, 'reason': 'forbidden'})
            with hall_lock:
                state = hall_load()
            self.hall_token = True
            return self.reply(200, {'ok': True, 'state': state})
        if self.path.split('?')[0] != '/mind':
            return super().do_GET()
        # Whether a model is there, and the token the page must send with each question. Same-origin pages only can read it.
        if self.headers.get('Host') not in HOSTS:
            return self.reply(403, {'error': 'Not from here.'})
        self.mind_token = True
        return self.reply(200, {'available': bool(KEY[0]), 'model': MIND_MODEL})

    def checked_body(self, header, token, limit):
        """The same gate for every POST: this Host, this Origin, this endpoint's token, a JSON body of a sane length.
        Returns the raw body, or None after replying."""
        if self.headers.get('Host') not in HOSTS or self.headers.get('Origin') not in ORIGINS:
            return self.reply(403, {'ok': False, 'reason': 'forbidden'})
        if not same(self.headers.get(header), token):
            return self.reply(403, {'ok': False, 'reason': 'forbidden'})
        if self.headers.get('Transfer-Encoding') or (self.headers.get('Content-Type') or '').split(';')[0].strip() != 'application/json':
            return self.reply(415, {'ok': False, 'reason': 'bad'})
        try:
            n = int(self.headers.get('Content-Length', ''))
        except ValueError:
            return self.reply(411, {'ok': False, 'reason': 'bad'})
        if not 0 < n <= limit:
            return self.reply(413, {'ok': False, 'reason': 'bad'})
        return self.rfile.read(n)

    def do_POST(self):
        if self.path == '/hall':
            return self.post_hall()
        if self.path != '/mind':
            return self.reply(405, {'error': 'Not allowed.'})
        raw = self.checked_body('X-Mind-Token', MIND_TOKEN, 4096)
        if raw is None:
            return
        key = KEY[0]
        if not key:
            return self.reply(200, {'ok': False, 'reason': 'unavailable'})     # the game carries on with its own minds
        try:
            o = json.loads(raw, object_pairs_hook=no_repeats, parse_constant=lambda c: (_ for _ in ()).throw(ValueError(c)))
            bad = mind_problems(o)
        except Exception:                          # anything malformed is a plain 400, never a traceback
            return self.reply(400, {'ok': False, 'reason': 'bad'})
        if bad:
            return self.reply(400, {'ok': False, 'reason': 'bad', 'problems': bad})
        # A slot first: a busy reply costs nothing. Only a call that really goes out is counted against the budget.
        if not mind_slots.acquire(blocking=False):
            return self.reply(503, {'ok': False, 'reason': 'busy'})
        try:
            if not mind_budget():
                return self.reply(429, {'ok': False, 'reason': 'limit'})
            user, schema = mind_prompt(o)
            # Sonnet 5.5: no thinking field (it cannot be switched off with 'disabled'), no sampling settings; low effort keeps talk quick.
            body = {'model': MIND_MODEL, 'max_tokens': 600, 'system': SYSTEM, 'messages': [{'role': 'user', 'content': user}],
                    'output_config': {'effort': 'low', 'format': {'type': 'json_schema', 'schema': schema}}, 'fallbacks': 'default'}
            stop, text = call_model(body, key, MIND_TIMEOUT)
        except Exception:                          # timeouts, network, the API saying no: never the key, never the prompt
            return self.reply(200, {'ok': False, 'reason': 'error'})
        finally:
            mind_slots.release()
        if stop == 'refusal':
            return self.reply(200, {'ok': False, 'reason': 'refused'})
        result = mind_answer(o, text)
        if result is None:
            return self.reply(200, {'ok': False, 'reason': 'bad'})
        return self.reply(200, {'ok': True, 'kind': o['kind'], 'result': result})

    def post_hall(self):
        raw = self.checked_body('X-Hall-Token', HALL_TOKEN, HALL_BODY)
        if raw is None:
            return
        try:
            o = json.loads(raw, object_pairs_hook=no_repeats, parse_constant=lambda c: (_ for _ in ()).throw(ValueError(c)))
            bad = hall_problems(o)
        except Exception:                          # anything malformed is a plain 400, never a traceback
            return self.reply(400, {'ok': False, 'reason': 'bad'})
        if bad:
            return self.reply(400, {'ok': False, 'reason': 'bad', 'problems': bad})
        if not write_budget():
            return self.reply(429, {'ok': False, 'reason': 'limit'})
        lesson = None
        if o['kind'] == 'learn':
            with hall_lock:
                now = hall_load()
            if o['epoch'] != now['epoch']:            # a lesson from before a reset: never undo the reset with it
                return self.reply(409, {'ok': False, 'reason': 'stale', 'state': now})
            lesson = ask_coach(o, now['playbook'])    # outside the lock: the model may take a while
        with hall_lock:                               # read, change and write in one go, so two lessons cannot cross
            state = hall_load()
            if o['kind'] == 'reset':
                state = dict(hall_default(), epoch=min(state['epoch'] + 1, 10 ** 9))
            elif o['epoch'] != state['epoch']:        # the reset came while the coach was thinking
                return self.reply(409, {'ok': False, 'reason': 'stale', 'state': state})
            else:
                target = lesson['playbook'] if lesson else o['proposal']
                state['playbook'] = hall_blend(state['playbook'], target, o['summary']['shift'])
                state['wren'] = {'rows': {k: [round(x, 2) for x in r] for k, r in o['wren']['rows'].items()}, 'n': o['wren']['n']}
                state['fights'] = min(state['fights'] + 1, 10 ** 7)
                state['coach'] = 'model' if lesson else 'local'
                state['habits'] = lesson['habits'] if lesson else state['habits']
                state['focus'] = lesson['focus'] if lesson else ''
            state['updated'] = int(time.time())
            try:
                hall_write(state)
            except (OSError, ValueError):
                return self.reply(500, {'ok': False, 'reason': 'unsaved'})
        return self.reply(200, {'ok': True, 'state': state})

    def do_DELETE(self):
        self.reply(405, {'error': 'Not allowed.'})
    do_PATCH = do_DELETE


# The browser asks for dozens of files at once; the default queue of 5 drops some, and the 3D view fails to start.
class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128


if __name__ == '__main__':
    if ENV_NOTE:
        print(ENV_NOTE)
    print('Model help is ' + ('on.' if KEY[0] else 'off (no ANTHROPIC_API_KEY in the environment or .env).'))
    Server(('127.0.0.1', PORT), functools.partial(Handler, directory=here)).serve_forever()
