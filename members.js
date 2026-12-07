// The sixteen Lambdas, carried over from pledge-site (src/content.js).
//
// type: 'key'    → turning key, lid rolls down onto the grey roll
//       'corner' → corner ring tab, lid peels diagonally (mirror: peels from the top right)
//       'middle' → middle ring tab, lid rolls down from the top
// tin:   the hand-drawn can lids (assets/cans), cut out of the class's drawing sheets
// lidBox: where the whole can drawing sits relative to the can body, in % of the body
//         (left, top, width, height): ring pulls and keys hang outside the body
// bait: from the class fish sheet (left out where it's still unknown)
// photo: headshot. No headshots yet, so the placeholders are reused.
// TODO: year / major / hometown for everyone (only 3 were in Figma; sidy's came from the Dream 18 mockup).
// can: the closed and opened tin drawings from Figma (assets/tincans), [width, height] of the art.
//      Both states share one frame so they line up. type follows the drawings: key (turning key),
//      middle (ring at the top middle) or corner (ring at the top left).
const CANS = {
  ally: [633, 822], heather: [632, 820], gianna: [597, 811], mira: [583, 818], lily: [582, 812], max: [584, 849],
  sidy: [582, 848], tyler: [583, 851], melinda: [583, 850], diya: [586, 816], kaela: [580, 847],
  raymond: [582, 812], sydney: [632, 821], kayla: [631, 828], karina: [629, 834], sumant: [584, 848],
};
const LID_BOXES = {"ally": [-13.84, -1.77, 117.41, 103.54], "diya": [-1.04, -9.92, 112.15, 110.52], "gianna": [-2.66, -11.25, 108.28, 111.68], "heather": [-3.83, -12.13, 104.47, 112.52], "kaela": [-3.56, -2.05, 107.11, 103.81], "karina": [-5.26, -11.34, 106.25, 111.96], "kayla": [-13.33, -1.77, 116.89, 103.54], "lily": [-3.12, -1.77, 107.14, 103.83], "max": [-3.1, -12.15, 104.64, 112.55], "melinda": [-2.67, -1.78, 106.22, 103.55], "mira": [-1.94, -8.77, 113.27, 109.43], "raymond": [-4.0, -1.77, 107.11, 103.54], "sidy": [-4.76, -12.38, 106.03, 112.77], "sumant": [-3.12, -1.76, 107.14, 103.53], "sydney": [-13.33, -1.77, 116.44, 103.54], "tyler": [-2.77, -17.58, 105.54, 117.96]};

export const members = [
  { id: 'ally', bait: 'Challengers', name: 'ally nguyen', type: 'key', year: 'freshman', major: 'art and design', hometown: 'skokie, il' },
  { id: 'diya', bait: 'Spotify DJ', name: 'diya rudra sundaram', type: 'middle', year: 'freshman', major: 'architecture', hometown: 'arlington, va' },
  { id: 'gianna', name: 'gianna grilli', type: 'middle', year: 'freshman', major: 'art & design', hometown: 'westwood, ma' },
  { id: 'heather', bait: 'Bojack Horseman', name: 'heather solano', type: 'key' },
  { id: 'kaela', bait: 'Hunger Games', name: 'kaela espinoza', type: 'corner' },
  { id: 'karina', bait: 'Pomegranate seeds', name: 'karina calderon', type: 'key' },
  { id: 'kayla', name: 'kayla rojas', type: 'key' },
  { id: 'lily', name: 'lily an', type: 'middle' },
  { id: 'max', name: 'maxim gabel', type: 'corner' },
  { id: 'melinda', bait: 'Vegan hot dogs', name: 'melinda cordero salinas', type: 'corner' },
  { id: 'mira', bait: 'House Music', name: 'mira hubly', type: 'middle' },
  { id: 'raymond', name: 'raymond lin', type: 'middle' },
  { id: 'sidy', bait: 'Sour Skittles', name: 'sidy tariq', type: 'corner', year: 'freshman', major: 'urban technology', hometown: 'los angeles, ca' },
  { id: 'sumant', bait: 'Nongshim Ramen', name: 'sumant rajkumar', type: 'corner' },
  { id: 'sydney', bait: 'Cucumbers', name: 'sydney starkey', type: 'key' },
  { id: 'tyler', bait: 'Arizona Arnold Palmer', name: 'tyler genthe', type: 'corner' },
].map((m, i) => ({
  lidBox: LID_BOXES[m.id],
  can: CANS[m.id],
  year: 'year tbd',
  major: 'major tbd',
  hometown: 'hometown tbd',
  photo: `assets/heads/head-${(i % 6) + 1}.jpg`,
  tin: `assets/cans/${m.id}.png`,
  ...m,
}));
