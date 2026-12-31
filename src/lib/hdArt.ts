/**
 * The official card pictures are 285 × 420 and heavily compressed. `public/game-art/hd` holds a
 * cleaned copy of each at twice the size, named after the start of the official file name, so a
 * picture Supercell replaces or adds simply falls back to the official one.
 */
const FOLDERS: Record<string, string> = { cards: "c", cardevolutions: "e", cardheroes: "h" };
const HD = new Set((
  "c-T_e4YLbu c-iLlotr6G c0lIoYf3Y_ c0p0gd0XaV c12n1CesxK c16-BqusVv c1ArKfLJxY c2GKMkBrAr c2onG4t4-C c3En2cz0IS " +
  "c3JntJV62a c7MaJLa6hK c7dxh2-yCB c98HDkG218 c9XL5BP2mq cASSQJG_Mo cAvli3W7Bx cAxr4ox5_b cBGLo3Grsp cBmpK3bqEA " +
  "cBykyeWDqz cC88C5JH_F cCLxP2o0iX cCd9R56yra cCoZdp5Pps cE6RWrnCuk cEnIcvO21h cFSDFotjaX cFlsoci-Y6 cFmltc4j3V " +
  "cGITl06sa2 cGSHY_wroo cGb0G1yNy0 cI1M20_Zs_ cIcp8BIyyf cIe07nQNK9 cKV48DfwVH cKVVOgdn40 cKdwXcoigS cLPg7AGjGI " +
  "cLjSfSbwQf cM7fXlrKXH cMVj028nML cMWWBZqiQe cMej7vnv4H cMlArURKhn cNA6W8S1JB cNHflxzVAQ cNpCrXDEDB cNzo5Gjbh7 " +
  "cO2NycChSN cOQPfGgT5m cOiwnGrxFM cQJB-QK1QJ cQWDdXMKJN cQZfHRpLRm cQaJyerT7f cRsFaHgB3w cSU4qFXmbQ cSoW16cY3j " +
  "cTex1C48UT cTvJsuu2S4 cU2KZ3g0wy cUbu0oUl8t cUogMnGHQX cV5sJlPuo2 cVNabB1WKn cVRjL0yVLz cW3dkw0HTw cW4Hmp8MTS " +
  "cWJd207D0O cWKd4-IAFs cWyjq5l0IX cX0dTFs7OG cX_DQUye_O cXeQXcrUu5 cY4yWvdwBC c_J2GhbkX3 c_iDwuDLex c_uChZkNHA " +
  "c_xPphEfC8 caqwxRz8HX cbAwMcqp9E cbGP21OOmc cc1rL3LO1U ccUfU4UowR ccfwk1vzeh ccjC9n4AvE cdCd69_wN9 cdY-gSseki " +
  "cdyc50V2cp ceN2TKUYbi cfAOToOi1p cfO-Xah8XZ cfpnESbYqe cho0nOG2y3 chzKNE3QwF ci0RoY1fs6 ciqbDiG7yY cjAj1Q5rcl " +
  "cjcNyYGUiX cl8ZdzzNLc clPOSw6H7Y clZD9MILQv clv1budiaf cmHVCet-1T cmQ20B49dX cmnlRaNtmf cnZK1y-beL cnpdmCnET7 " +
  "cnuceG9o7r coO7iKMU5m cp7OQmOAFT cpuhMsZjCI cqBipxLo-3 cqPOtg9uON cr05cmpwV1 crirYRyHPc ctN9h6lnMN cunicRQ975 " +
  "cvCB4DWCcr cvD24bBgK4 cvqTzGAjse cwC6Cm9rKL cy5HDbKtTb cyHGpoEnmU cy_9ptoQP3 czVQ9Hme1h e0lIoYf3Y_ e12n1CesxK " +
  "e3En2cz0IS e7MaJLa6hK e7dxh2-yCB e9XL5BP2mq eASSQJG_Mo eAxr4ox5_b eBmpK3bqEA eC88C5JH_F eCoZdp5Pps eE6RWrnCuk " +
  "eEnIcvO21h eMej7vnv4H eMlArURKhn eO2NycChSN eOiwnGrxFM eSoW16cY3j eTex1C48UT eTvJsuu2S4 eVNabB1WKn eW4Hmp8MTS " +
  "eWyjq5l0IX e_uChZkNHA e_xPphEfC8 ebAwMcqp9E ec1rL3LO1U ecfwk1vzeh ecjC9n4AvE edyc50V2cp eeN2TKUYbi efAOToOi1p " +
  "eiqbDiG7yY ejAj1Q5rcl ejcNyYGUiX elPOSw6H7Y elv1budiaf emnlRaNtmf enZK1y-beL eoO7iKMU5m etN9h6lnMN evCB4DWCcr " +
  "evD24bBgK4 ewC6Cm9rKL ey5HDbKtTb h-T_e4YLbu h0lIoYf3Y_ hAvli3W7Bx hAxr4ox5_b hFmltc4j3V hGb0G1yNy0 hLjSfSbwQf " +
  "hM7fXlrKXH hMej7vnv4H hNA6W8S1JB hRsFaHgB3w hSU4qFXmbQ hTex1C48UT hW3dkw0HTw hX_DQUye_O hjAj1Q5rcl hqBipxLo-3 " +
  "hr05cmpwV1 "
).trim().split(" "));

/** The sharper local copy of an official card picture, when there is one. */
export function hdCardArt(url: string | undefined): string | null {
  const match = url?.match(/^https:\/\/api-assets\.clashroyale\.com\/(\w+)\/300\/([\w-]{9})[\w-]*\.png$/);
  const id = match && FOLDERS[match[1]] && FOLDERS[match[1]] + match[2];
  return id && HD.has(id) ? `/game-art/hd/${id}.webp` : null;
}

/** A character's full-size cut-out; `/game-art/cards` keeps the small copy for thumbnails. */
export const hdCharacter = (cutout: string): string => cutout.replace("/game-art/cards/", "/game-art/characters/");
