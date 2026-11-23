import type { CutsceneId, SubStageId } from './types';

export interface CutscenePanelSpec {
  id: string;
  speaker: string;
  text: string;
  mood: 'warm' | 'neon' | 'cold' | 'dark' | 'dawn' | 'feast';
  sceneTag: string;
}

export interface CutsceneDefinition {
  id: CutsceneId;
  title: string;
  panels: CutscenePanelSpec[];
  nextAction: { type: 'stage'; stageId: SubStageId } | { type: 'completed' };
}

export const CUTSCENES: Record<CutsceneId, CutsceneDefinition> = {
  prologue: {
    id: 'prologue',
    title: '프롤로그: 집을 떠나는 둘째',
    nextAction: { type: 'stage', stageId: '1-1' },
    panels: [
      {
        id: 'pro-1',
        speaker: '해설',
        text: '따뜻한 햇살이 비추는 아버지의 집. 큰아들은 오늘도 묵묵히 밭에서 일하지만, 표정은 어딘가 굳어 있습니다.',
        mood: 'warm',
        sceneTag: 'farm_brother',
      },
      {
        id: 'pro-2',
        speaker: '둘째 아들',
        text: '아버지, 제가 받을 유산의 몫을 지금 미리 주십시오! 이 답답한 시골을 떠나 내 힘으로 멋지게 살아보고 싶습니다.',
        mood: 'warm',
        sceneTag: 'ask_inheritance',
      },
      {
        id: 'pro-3',
        speaker: '둘째 아들',
        text: '두둑한 금화 자루를 쥐고 화려한 네온빛 도시로 출발! 이제부터 내가 주인이야!',
        mood: 'neon',
        sceneTag: 'leave_for_city',
      },
    ],
  },
  intermission_1: {
    id: 'intermission_1',
    title: '차가운 등 돌림과 흉년',
    nextAction: { type: 'stage', stageId: '2-1' },
    panels: [
      {
        id: 'int1-1',
        speaker: '해설',
        text: '주머니가 비자 어제까지 웃으며 박수 치던 친구들은 싸늘하게 등을 돌리고 그림자 속으로 사라졌습니다.',
        mood: 'cold',
        sceneTag: 'friends_turn_away',
      },
      {
        id: 'int1-2',
        speaker: '둘째 아들',
        text: '설상가상으로 온 나라에 큰 흉년까지 들었어... 살려면 뭐라도 해야 해. 돼지 치는 일이라도 구걸할 수밖에...',
        mood: 'dark',
        sceneTag: 'enter_pig_pen',
      },
    ],
  },
  intermission_2: {
    id: 'intermission_2',
    title: '깨달음: 밑바닥에서 떠오른 아버지의 집',
    nextAction: { type: 'stage', stageId: '3-1' },
    panels: [
      {
        id: 'int2-1',
        speaker: '둘째 아들',
        text: '돼지들이 먹는 쥐엄열매조차 아무도 주지 않아... 내 신세가 왜 이 지경이 되었을까.',
        mood: 'dark',
        sceneTag: 'slump_in_mud',
      },
      {
        id: 'int2-2',
        speaker: '둘째 아들',
        text: '아... 내 아버지 집에는 양식이 풍족한 품꾼이 얼마나 많은고! 나는 여기서 주려 죽는구나.',
        mood: 'dawn',
        sceneTag: 'remember_home_table',
      },
      {
        id: 'int2-3',
        speaker: '둘째 아들',
        text: '내가 일어나 아버지께 가서, 하늘과 아버지께 죄를 지었으니 아들이라 불릴 자격이 없고 품꾼의 하나로 써달라고 말씀드리자.',
        mood: 'dawn',
        sceneTag: 'resolve_to_return',
      },
    ],
  },
  intermission_3: {
    id: 'intermission_3',
    title: '집 앞에서의 망설임',
    nextAction: { type: 'stage', stageId: '4-1' },
    panels: [
      {
        id: 'int3-1',
        speaker: '해설',
        text: '거친 광야를 지나 마침내 저 멀리 그리운 아버지 집의 지붕과 불빛이 보이기 시작했습니다.',
        mood: 'dawn',
        sceneTag: 'glimpse_of_home',
      },
      {
        id: 'int3-2',
        speaker: '둘째 아들',
        text: '하지만 내 이 남루하고 더러운 몰골을 보라지... 과연 아버지가, 그리고 형이 나를 받아줄까?',
        mood: 'cold',
        sceneTag: 'hesitate_at_road',
      },
    ],
  },
  epilogue: {
    id: 'epilogue',
    title: '에필로그: 두 탕자와 한 아버지',
    nextAction: { type: 'completed' },
    panels: [
      {
        id: 'epi-1',
        speaker: '아버지',
        text: '제일 좋은 옷을 내어 입히고 손에 가락지를 끼우고 발에 신을 신기라! 죽었다가 다시 살아난 내 아들이 돌아왔다!',
        mood: 'feast',
        sceneTag: 'robe_and_ring',
      },
      {
        id: 'epi-2',
        speaker: '첫째 아들',
        text: '밖에서 일하고 돌아오니 집 안에 풍악 소리가 요란하군... 아버지의 재산을 다 날린 저 동생을 위해 송아지를 잡으셨다고?!',
        mood: 'cold',
        sceneTag: 'elder_angry_outside',
      },
      {
        id: 'epi-3',
        speaker: '해설',
        text: '둘째를 맞이하러 멀리까지 달려 나가셨던 아버지가, 이번에는 화가 나서 들어오지 않는 첫째를 향해 친히 밖으로 걸어 나오셨습니다.',
        mood: 'warm',
        sceneTag: 'father_walks_out',
      },
      {
        id: 'epi-4',
        speaker: '아버지',
        text: '얘야, 너는 항상 나와 함께 있으니 내 것이 다 네 것이로다. 이 네 동생은 죽었다가 살아났으니 우리가 즐거워하고 기뻐하는 것이 마땅하구나.',
        mood: 'warm',
        sceneTag: 'father_persuades_elder',
      },
      {
        id: 'epi-5',
        speaker: '메시지',
        text: '집을 떠났던 둘째도, 집 안에서 아버지의 마음을 몰랐던 첫째도 모두 잃어버린 아들이었습니다. 그리고 두 아들을 향해 먼저 밖으로 걸어 나오신 분은 끝까지 아버지였습니다.',
        mood: 'feast',
        sceneTag: 'final_message',
      },
    ],
  },
};

export function getNextTransitionAfterCutscene(
  cutsceneId: CutsceneId,
): { type: 'stage'; stageId: SubStageId } | { type: 'completed' } {
  return CUTSCENES[cutsceneId].nextAction;
}
