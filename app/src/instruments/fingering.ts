// Where to press each note on a guitar's neck, so that the hand moves as little as possible over the whole piece.
// It is a suggestion from the notes alone, not the printed tablature. Only the user can set the string of a note.
export interface Place { string: number; fret: number }  // string 0 is the thickest, fret 0 the open string
/** `midi`: what sounds, not what is written. `string`: the one that the user has set. */
export interface Pressed { id: number; midi: number; string?: number }

export const STRINGS = [40, 45, 50, 55, 59, 64], FRETS = 22;
const REACH = 3;  // frets between the lowest and the highest finger
const MOVE = 1, FRET = 0.05;  // what it costs to move the hand by one fret, and to press one fret higher
const KEPT = 40;  // how many ways to play are followed at once

/** All places of a note, from the lowest fret. */
export const placesOf = (midi: number): Place[] =>
  STRINGS.map((open, string) => ({string, fret: midi - open})).filter(({fret}) => fret >= 0 && fret <= FRETS).toReversed();

type Tone = Omit<Pressed, "id">;

/** Places for the notes of a chord, by their pitch, with the pressed frets from `low` to `high`; low is Infinity if none is pressed. */
interface Way { places: Map<number, Place>; strings: number; low: number; high: number; cost: number }

/** One way to have played up to here. `held`: the places of the notes that sound, by their pitch. */
interface State { cost: number; hand: number; held: Map<number, Place>; way: Way | null; before: State | null }

/** `moments`: all notes that sound at each time when one starts, held ones too. For each id its place, or null where there is none for it. */
export function fingering(moments: Pressed[][]): Map<number, Place | null> {
  const known = new Map<string, Way[]>(), started = new Set<number>();
  const waysOf = (chord: Tone[]) => {
    const key = chord.map(({midi, string}) => `${midi} ${string}`).join();
    if (!known.has(key)) known.set(key, allWays(chord));
    return known.get(key)!;
  };

  let states: State[] = [{cost: 0, hand: 1, held: new Map(), way: null, before: null}];
  const ends = moments.map(moment => {
    const sounding = new Set(moment.filter(({id}) => started.has(id)).map(({midi}) => midi));
    const struck = [...Map.groupBy(moment, ({midi}) => midi)].filter(([midi]) => !sounding.has(midi)).sort(([a], [b]) => a - b)
      .map(([midi, notes]): Tone => ({midi, string: notes.find(({string}) => string !== undefined)?.string}));
    for (const {id} of moment) started.add(id);
    states = states.map(state => ({...state, held: new Map([...state.held].filter(([midi]) => sounding.has(midi))), way: null, before: state}));
    states = follow(states, waysOf(struck)) ?? follow(states, waysOf(mostOf(struck, chord => follow(states, waysOf(chord)) !== null)))!;
    return states;
  });

  const places = new Map<number, Place | null>();
  let state: State | null = ends.at(-1)?.[0] ?? null;  // the cheapest one, and from there back
  for (const moment of moments.toReversed()) {
    for (const {id, midi} of moment) places.set(id, state!.held.get(midi) ?? null);
    state = state!.before;
  }
  return places;
}

/** As many notes as can be played, from the lowest and the highest inwards. */
function mostOf(chord: Tone[], playable: (chord: Tone[]) => boolean): Tone[] {
  const outerFirst = chord.map((_, i) => i % 2 ? chord[chord.length - (i + 1) / 2] : chord[i / 2]);
  let most: Tone[] = [];
  for (const tone of outerFirst) {
    const more = [...most, tone].sort((a, b) => a.midi - b.midi);
    if (playable(more)) most = more;
  }
  return most;
}

/** The cheapest ways to go on, or null if there is none beside what is held. */
function follow(states: State[], ways: Way[]): State[] | null {
  const best = new Map<string, State[]>();  // for each way to hold what sounds on, the best state before each of the ways
  for (const state of states) {
    const held = [...state.held.values()], key = held.map(({string, fret}) => `${string} ${fret}`).join();
    if (!best.has(key)) best.set(key, []);
    const found = best.get(key)!, strings = held.reduce((all, {string}) => all | 1 << string, 0);
    const pressed = held.map(({fret}) => fret).filter(fret => fret > 0), low = Math.min(...pressed), high = Math.max(...pressed);
    ways.forEach((way, i) => {
      if (way.strings & strings) return;
      const lowest = Math.min(low, way.low), highest = Math.max(high, way.high);
      if (highest - lowest > Math.max(REACH, high - low, way.high - way.low)) return;  // on strings that the user has set, one can be out of reach
      const hand = lowest === Infinity ? state.hand : Math.max(1, Math.min(Math.max(state.hand, highest - REACH), lowest));
      const cost = state.cost + way.cost + MOVE * Math.abs(hand - state.hand);
      if (!(found[i]?.cost <= cost)) found[i] = {cost, hand, held: state.held, way, before: state.before};
    });
  }
  const all = [...best.values()].flatMap(found => found.filter(Boolean)).sort((a, b) => a.cost - b.cost).slice(0, KEPT);
  return all.length ? all.map(state => ({...state, held: new Map([...state.held, ...state.way!.places])})) : null;
}

/** All ways to play a chord, each note on a string of its own and in reach of one hand, if the user hasn't set their strings. */
function allWays(chord: Tone[]): Way[] {
  let ways: Way[] = [{places: new Map(), strings: 0, low: Infinity, high: -Infinity, cost: 0}];
  for (const {midi, string: set} of chord) {
    const all = placesOf(midi), known = all.filter(({string}) => string === set), places = known.length ? known : all;
    ways = ways.flatMap(way => places.flatMap((place): Way[] => {
      const {string, fret} = place, low = fret ? Math.min(way.low, fret) : way.low, high = Math.max(way.high, fret || -Infinity);
      if (way.strings & 1 << string || (high - low > Math.max(REACH, way.high - way.low) && !known.length)) return [];
      return [{places: new Map(way.places).set(midi, place), strings: way.strings | 1 << string, low, high, cost: way.cost + FRET * fret}];
    }));
  }
  return ways;
}
