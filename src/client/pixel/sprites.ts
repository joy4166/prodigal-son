import { PALETTE } from './palette';
import type { ObstacleKind } from '../../shared/types';

export type SpriteMatrix = readonly string[];

// Helper sanity: every row in each 16x16 sprite is 16 chars; 8x8 fx is 8 chars.
const PLAYER_WALK: SpriteMatrix = [
  '....KKKKKKKK....',
  '...KTTTTTTTTK...',
  '..KTTKKKKKKTTK..',
  '..KTKSSSSSSKTK..',
  '..KKKSKWWKSKKK..',
  '...KSSSSSSSSK...',
  '...KSSsKKsSSK...',
  '..KKKBBBBBBKKK..',
  '.KBBYBBBBBBYBBK.',
  '.KBBBBBBBBBBBBK.',
  '.KSSBBBBBBBBSSK.',
  '..KKbbbbbbbbKK..',
  '...KDDDDDDDDK...',
  '...KDDK..KDDK...',
  '...KttK..KttK...',
  '...KKKK..KKKK...',
];

const PLAYER_JITTER: SpriteMatrix = [
  '...KKKKKKKKKK...',
  '..KTTKKKKKKTTK..',
  '.KTKSSSSSSSSKTK.',
  '.KKSKWKSSKWKSKK.',
  '..KSSWWWWWWSSK..',
  '..KSSsKrrKsSSK..',
  '.KKKBBBBBBBBKKK.',
  'KBBYBBBBBBBBYBBK',
  'KSSKBBBBBBBBKSSK',
  '.KK.KbbbbbbK.KK.',
  '...KDDDDDDDDK...',
  '..KDDK....KDDK..',
  '..KttK....KttK..',
  '..KKKK....KKKK..',
  '................',
  '................',
];

const PLAYER_FALL: SpriteMatrix = [
  '...KK......KK...',
  '..KSSK....KSSK..',
  '...KBBKKKKBBK...',
  '...KBBBBBBBBK...',
  '..KTTKKKKKKTTK..',
  '..KTKSSSSSSKTK..',
  '..KKSKWWWWKSKK..',
  '...KSSSSSSSSK...',
  '...KbbbbbbbbK...',
  '...KDDDDDDDDK...',
  '....KttKKttK....',
  '....KKK..KKK....',
  '................',
  '................',
  '................',
  '................',
];

const FATHER_RUN: SpriteMatrix = [
  '....KKKKKKKK....',
  '...KWWWWWWWWK...',
  '..KWWKKKKKKWWK..',
  '..KWKSSSSSSKWK..',
  '..KKKSKWWKSKKK..',
  '..KWWWWWWWWWWK..',
  '..KWWRRRRRRWWK..',
  '.KKRRRRYYRRRRKK.',
  'KRRRRYYYYYYRRRRK',
  'KSSRRRRRRRRRRSSK',
  '.KKrrrrrrrrrrKK.',
  '..KRRRRRRRRRRK..',
  '..KrrrrrrrrrrK..',
  '...KDDK..KDDK...',
  '...KDDK..KDDK...',
  '...KKKK..KKKK...',
];

const CAROB_POD: SpriteMatrix = [
  '......KKKK......',
  '....KKVVVVKK....',
  '...KVVWWWWvVK...',
  '..KVVVVVVvvvvK..',
  '..KVVvKVVvvvKK..',
  '...KKvvvVVvvK...',
  '....KvvvvvvK....',
  '.....KKKKKK.....',
];

const CUP_SPRITE: SpriteMatrix = [
  '....KKKKKKKK....',
  '...KYYYYYYYYK...',
  '..KYYMMMMMMYYK..',
  '..KYMMRRRRMMYK..',
  '...KYYMMMMYYK...',
  '...KYYYYYYYYK...',
  '....KyyyyyyK....',
  '.....KKYYKK.....',
  '......KYYK......',
  '......KyyK......',
  '.....KYYYYK.....',
  '....KYYYYYYK....',
  '....KKKKKKKK....',
];

const DANCER_DEFAULT: SpriteMatrix = [
  '....KKKKKKKK....',
  '...KPPPPPPPPK...',
  '..KPPKKKKKKPPK..',
  '..KPKSSSSSSKPK..',
  '..KKKSKWWSKSKK..',
  '...KSSSSSSSSK...',
  '...KKMMMMMMKK...',
  '..KMMRMMMMRMMK..',
  '.KSSMMMMMMMMSSK.',
  '..KKMMMMMMMMKK..',
  '...KmMMMMMMmK...',
  '..KmmMMMMMMmmK..',
  '..KKmmmmmmmmKK..',
  '....KSSKKSSK....',
  '....KMMKKMMK....',
  '....KKKKKKKK....',
];

const DANCER_ALT: SpriteMatrix = [
  '....KKKKKKKK....',
  '...KEEEEEEEEK...',
  '..KEEKKKKKKEEK..',
  '..KEKLLLLLLKEK..',
  '..KKKLKHHKLKKK..',
  '...KLLLLLLLLK...',
  '...KKHHHHHHKK...',
  '..KHHHHHHHHHHK..',
  '..KLKHHHHHHKLK..',
  '...KKEEEEEEKK...',
  '...KEEEEEEEEK...',
  '..KEEEEEEEEEEK..',
  '..KKeeeeeeeeKK..',
  '....KLLKKLLK....',
  '....KEEKKKEK....',
  '....KKKKKKKK....',
];

const LUXURY_SPRITE: SpriteMatrix = [
  '.....KKKKKK.....',
  '...KKCCCCCCKK...',
  '..KCCWWWWWWCCK..',
  '.KCCYYYYYYYYCCK.',
  '.KYYYYKKKKYYYYK.',
  'KYYKKKKKKKKKKYYK',
  'KYKYYYYYYYYYYKYK',
  'KYKYyCCCCCCyYKYK',
  'KYKYyCCCCCCyYKYK',
  'KYKyyyyyyyyyyKYK',
  'KYYYYYYYYYYYYYYK',
  '.KKKKKKKKKKKKKK.',
];

const FEAST_SPRITE: SpriteMatrix = [
  '....KKKKKKKK....',
  '..KKRRRRRRRRKK..',
  '.KRRYYYYYYYYRRK.',
  'KROOOOOOOOOOOORK',
  'KOOYYYYWWYYYYOOK',
  'KTTTTTTTTTTTTTTK',
  'KWWWWWWWWWWWWWWK',
  'KttttttttttttttK',
  '.KDDK......KDDK.',
  '.KDDK......KDDK.',
  '.KKKK......KKKK.',
];

const FAKE_FRIEND_DEFAULT: SpriteMatrix = [
  '....KKKKKKKK....',
  '...KMMMMMMMMK...',
  '..KMMKKKKKKMMK..',
  '..KMKSSSSSSKMK..',
  '..KKKSKWWKSKKK..',
  '...KSSWWWWSSK...',
  '..KKKCCCCCCKKK..',
  '.KCCYCCCCCCYCCK.',
  '.KSSCCCCCCCCSSK.',
  '..KKccccccccKK..',
  '...KEEEEEEEEK...',
  '...KEEK..KEEK...',
  '...KKK....KKK...',
];

const FAKE_FRIEND_ALT: SpriteMatrix = [
  '....KKKKKKKK....',
  '...KEEEEEEEEK...',
  '..KEEKKKKKKEEK..',
  '..KEKLLLLLLKEK..',
  '..KKKHKLLKHKKK..',
  '...KLLKKKKLLK...',
  '..KKKHHHHHHKKK..',
  '.KHHhhhhhhhhHHK.',
  '.KLLhhhhhhhhLLK.',
  '..KKEEEEEEEEKK..',
  '...KEEEEEEEEK...',
  '...KEEK..KEEK...',
  '...KKK....KKK...',
];

const BILL_SPRITE: SpriteMatrix = [
  '..KKKKKKKKKKKK..',
  '.KWWWWWWWWWWWWK.',
  '.KWWRRRRRRRRWWK.',
  '.KWWWWWWWWWWWWK.',
  '.KWWKKKKKKKKWWK.',
  '.KWWWWWWWWWWWWK.',
  '.KWWRRRWWWRRWWK.',
  '.KWWWWWWWWWWWWK.',
  '.KWWKKKKKKKKWWK.',
  '.KWWWWWWWWWWWWK.',
  '.KLLLLLLLLLLLLK.',
  '..KKKKKKKKKKKK..',
];

const PIG_SPRITE: SpriteMatrix = [
  '....KK....KK....',
  '...KNNKKKKNNK...',
  '..KNNNNNNNNNNK..',
  '.KNNKWWNNKWWNNK.',
  '.KNNNNNNnNNNNNK.',
  'KNNNNnKKKKnNNNNK',
  'KNNNNnKnnKnNNNNK',
  'KNNNNNNNNNNNNNNK',
  '.KNNnnnnnnnnNNK.',
  '..KnnK....KnnK..',
  '..KnnK....KnnK..',
  '..KKKK....KKKK..',
];

const DEBTOR_SPRITE: SpriteMatrix = [
  '....KKKKKKKK....',
  '...KEEEEEEEEK...',
  '..KEKKKKKKKKKE..',
  '..KEKSSSSSSKEK..',
  '..KKSKKSSKKSKK..',
  '...KSSKKKKSSK...',
  '..KKKRRRRRRKKK..',
  '.KRRKEEEEEEKRRK.',
  '.KSSKEEEEEEKSSK.',
  '..KKKEEEEEEKKK..',
  '...KDDDDDDDDK...',
  '...KDDK..KDDK...',
  '...KKKK..KKKK...',
];

const ROCK_SPRITE: SpriteMatrix = [
  '....KKKKKKKK....',
  '..KKTTTTTTTTKK..',
  '.KTTWWWWWWWWTTK.',
  'KTTLLLLLLTTTTTtK',
  'KTLLHHHHHHttttDK',
  'KTHHHEEEEEtttDDK',
  'KTHEEEEEEEttDDDK',
  '.KDDDDDDDDDDDDK.',
  '..KKKKKKKKKKKK..',
];

const SHAME_SHADOW_SPRITE: SpriteMatrix = [
  '....KKKKKKKK....',
  '..KKPPPPPPPPKK..',
  '.KPPppppppppPPK.',
  'KPppKKKKKKKKppPK',
  'KPpKRRRRRRRRKpPK',
  'KPpKRWWKKWWRKpPK',
  'KPpKRRRRRRRRKpPK',
  '.KPppppppppppPK.',
  '..KKppppppppKK..',
  '...KppKppKppK...',
  '....KK.KK.KK....',
];

const FX_COIN: SpriteMatrix = [
  '..KKKK..',
  '.KYYYYK.',
  'KYYWWYYK',
  'KYYKYyYK',
  'KYYKYyYK',
  'KYYyyYYK',
  '.KyyyyK.',
  '..KKKK..',
];

const FX_SWEAT: SpriteMatrix = [
  '...KK...',
  '..KCCK..',
  '.KCWWCK.',
  'KCCWWCCK',
  'KCCCCCCK',
  'KCCccCCK',
  '.KccccK.',
  '..KKKK..',
];

const FX_CLASH: SpriteMatrix = [
  '.K....K.',
  'KYK..KYK',
  '.KYKKYK.',
  '..KWWK..',
  '..KWWK..',
  '.KYKKYK.',
  'KYK..KYK',
  '.K....K.',
];

const FX_HEART: SpriteMatrix = [
  '.KK..KK.',
  'KRRKKRRK',
  'KRWRRRRK',
  'KRRRRRRK',
  '.KRRRRK.',
  '..KRRK..',
  '...KK...',
  '........',
];

const FX_CRACK: SpriteMatrix = [
  '..K......K......',
  '...K....K.......',
  '...KK..K...K....',
  '....K.K...K.....',
  '....KK...K......',
  '...K.K..KK......',
  '..K..KK..K......',
  '.K....K...K.....',
];

export const SPRITES: {
  playerWalk: SpriteMatrix;
  playerJitter: SpriteMatrix;
  playerFall: SpriteMatrix;
  fatherRun: SpriteMatrix;
  carobPod: SpriteMatrix;
  obstacles: Record<ObstacleKind, { default: SpriteMatrix; alt?: SpriteMatrix }>;
  fx: {
    coin: SpriteMatrix;
    sweat: SpriteMatrix;
    clash: SpriteMatrix;
    heart: SpriteMatrix;
    crack: SpriteMatrix;
  };
} = {
  playerWalk: PLAYER_WALK,
  playerJitter: PLAYER_JITTER,
  playerFall: PLAYER_FALL,
  fatherRun: FATHER_RUN,
  carobPod: CAROB_POD,
  obstacles: {
    cup: { default: CUP_SPRITE },
    dancer: { default: DANCER_DEFAULT, alt: DANCER_ALT },
    luxury: { default: LUXURY_SPRITE },
    feast: { default: FEAST_SPRITE },
    fake_friend: { default: FAKE_FRIEND_DEFAULT, alt: FAKE_FRIEND_ALT },
    bill: { default: BILL_SPRITE },
    pig: { default: PIG_SPRITE },
    debtor: { default: DEBTOR_SPRITE },
    rock: { default: ROCK_SPRITE },
    shame_shadow: { default: SHAME_SHADOW_SPRITE },
  },
  fx: {
    coin: FX_COIN,
    sweat: FX_SWEAT,
    clash: FX_CLASH,
    heart: FX_HEART,
    crack: FX_CRACK,
  },
};

export function drawPixelSprite(
  ctx: CanvasRenderingContext2D,
  matrix: SpriteMatrix,
  x: number,
  y: number,
  scale = 1,
): void {
  const pxSize = Math.max(1, Math.round(scale));
  const startX = Math.round(x);
  const startY = Math.round(y);
  for (let row = 0; row < matrix.length; row++) {
    const line = matrix[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === '.') continue;
      const color = PALETTE[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(startX + col * pxSize, startY + row * pxSize, pxSize, pxSize);
    }
  }
}
