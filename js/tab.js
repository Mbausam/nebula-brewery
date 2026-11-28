/**
 * Nebula Brewery — one tab at a time
 * Two tabs would each write their own idea of the game over the other's every thirty seconds.
 * So a tab that opens first asks whether another one is already playing, and the player picks
 * which of the two keeps the game.
 */

const CHANNEL = 'nebula-brewery-tab';
const WAIT = 250;               /* how long to listen for another tab before deciding there is none */
const LET_GO = 1500;            /* how long to give the other tab to save and stop */

/**
 * Settle which tab plays.
 *   ask()      shows "already open elsewhere: play here?" and resolves true or false
 *   onTaken()  runs in this tab later on, if another tab takes the game: save, then stop
 * Resolves to 'alone' (no other tab), 'taken' (the player chose this tab and the other let go)
 * or 'left' (the player left the game where it was; this tab must not start).
 */
export async function claimTab({ ask, onTaken }) {
    if (typeof BroadcastChannel === 'undefined') return 'alone';
    const me = Date.now().toString(36) + Math.random().toString(36).slice(2);
    const channel = new BroadcastChannel(CHANNEL);
    const say = (type) => channel.postMessage({ type, from: me });
    let playing = false, someoneThere = false, rival = null, released = null;

    channel.onmessage = (e) => {
        const m = e.data || {};
        if (!m.from || m.from === me) return;
        if (m.type === 'hello') {
            if (playing) say('present');
            else { rival = rival && rival < m.from ? rival : m.from; say('claiming'); }     /* two tabs opening at once: both must know */
        } else if (m.type === 'claiming') {
            if (!playing) rival = rival && rival < m.from ? rival : m.from;
        } else if (m.type === 'present') {
            someoneThere = true;
        } else if (m.type === 'takeover') {
            if (playing) { playing = false; onTaken(); say('released'); }
        } else if (m.type === 'released') {
            if (released) released();
        }
    };

    say('hello');
    await new Promise((r) => setTimeout(r, WAIT));
    /* when two tabs open in the same moment, the one with the lower id plays and the other asks */
    if (!someoneThere && !(rival && rival < me)) { playing = true; return 'alone'; }

    if (!(await ask())) { channel.close(); return 'left'; }
    const letGo = new Promise((r) => { released = r; setTimeout(r, LET_GO); });
    say('takeover');
    await letGo;
    playing = true;
    return 'taken';
}
