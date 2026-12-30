# A program whose output looks like real work. It logs every byte before it prints it, so the log is the truth.
#   program.py <log file> <seed> [once]        With "once" it sets its modes at the start and never again, as agents do.
#   SIGUSR1 prints 8 MB at once. SIGUSR2 ends the output.
import os, random, signal, sys, time, tty

log = os.open(sys.argv[1], os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
rnd = random.Random(int(sys.argv[2]))
tty.setraw(1)
burst = done = False
def on_burst(*_): global burst; burst = True
def on_done(*_): global done; done = True
signal.signal(signal.SIGUSR1, on_burst)
signal.signal(signal.SIGUSR2, on_done)

def put(text):
    data = text.encode()
    for fd in (log, 1):
        rest = data
        while rest:
            rest = rest[os.write(fd, rest):]
    return len(data)

words = 'build test Fähre Zürich 切符 予約 완료 “quoted” — … • café naïve 🚢 ✓ ✗ src/server/holds.ts error: warning: 0x7f'.split()
def words_line(n): return ' '.join(rnd.choice(words) for _ in range(n))
def color(): return rnd.choice(['\x1b[3%dm' % rnd.randrange(8), '\x1b[9%dm' % rnd.randrange(8), '\x1b[38;5;%dm' % rnd.randrange(256),
                                '\x1b[38;2;%d;%d;%dm' % tuple(rnd.randrange(256) for _ in range(3)), '\x1b[1m', '\x1b[2;3m', '\x1b[4m', '\x1b[7m', '\x1b[48;5;%dm' % rnd.randrange(256)])

def log_lines(): return ''.join(color() + words_line(rnd.randrange(1, 30)) + '\x1b[0m\r\n' for _ in range(rnd.randrange(1, 12)))
def progress(): return ''.join('\r\x1b[K%s %3d%% ' % ('█' * (i // 5), i) for i in range(0, 101, rnd.randrange(3, 20))) + '\r\n'
def rewrite_above():
    n = rnd.randrange(1, 6)
    return ''.join('row %d\r\n' % i for i in range(n)) + '\x1b[%dA' % n + ''.join('\x1b[2K' + color() + words_line(4) + '\x1b[0m\r\n' for _ in range(n))
def region(): return '\x1b7\x1b[5;20r\x1b[20;1H' + ''.join('\r\n' + words_line(5) for _ in range(6)) + '\x1b[r\x1b8'
def link(): return '\x1b]8;;https://example.com/%d\x07link\x1b]8;;\x07 \x1b]0;title %d\x07' % (rnd.randrange(99), rnd.randrange(99))
def wide(): return '予' * rnd.randrange(30, 120) + '\r\n'
full = False
def screen():  # a full-screen program that comes and goes
    global full
    full = not full
    if not full: return '\x1b[?2004l\x1b[?25h\x1b[?1049l'
    return '\x1b[?1049h\x1b[?25l\x1b[?2004h\x1b[2J' + ''.join('\x1b[%d;%dH%s%s\x1b[0m' % (rnd.randrange(1, 31), rnd.randrange(1, 90), color(), words_line(2)) for _ in range(20))
def paint(): return ''.join('\x1b[%d;%dH%s%s\x1b[0m\x1b[K' % (rnd.randrange(1, 31), rnd.randrange(1, 90), color(), words_line(3)) for _ in range(8))

once = len(sys.argv) > 3
if once: put('\x1b[?2004h\x1b[?1004h\x1b[?1h\x1b[?25l')  # bracketed paste, focus reports, cursor keys, no cursor
def some():
    if once: return rnd.choice([log_lines, progress, rewrite_above])()
    return rnd.choices([paint, screen], [30, 1])[0]() if full else rnd.choices([log_lines, progress, rewrite_above, region, link, wide, screen], [12, 3, 4, 2, 3, 1, 1])[0]()
while not done:
    if burst:
        burst, left = False, 8 << 20
        while left > 0: left -= put(some())
    put(some())
    time.sleep(rnd.random() * 0.02)
os.fsync(log)
while True: time.sleep(1)
