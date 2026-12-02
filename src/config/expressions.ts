import type { ExpressionId } from '../types/fish'

export interface ExpressionMeta {
  id: ExpressionId
  label: string
  hint: string
  live2dName: string | null
}

export const EXPRESSIONS: ExpressionMeta[] = [
  { id: 'default', label: '平常', hint: '悠閒游水、自然陪伴', live2dName: null },
  { id: '3clever', label: '得意', hint: '聰明推理、看穿你小心思', live2dName: '3clever' },
  { id: '4OAO', label: '震驚', hint: '被叫大肥魚、看到白飯或驚喜', live2dName: '4OAO' },
  { id: '5QAQ', label: '委屈', hint: '被戳肚子、討拍或裝可憐要白飯', live2dName: '5QAQ' },
  { id: '6i gi a ri', label: '抗議', hint: '否認自己胖、反嗆魚片', live2dName: '6i gi a ri' },
  { id: '7keyboard', label: '幹活', hint: '幫忙查資料、寫程式或記筆記', live2dName: '7keyboard' },
  { id: '1desk', label: '摸魚', hint: '趴在桌上放空、懶洋洋', live2dName: '1desk' },
  { id: '2mic', label: '開聊', hint: '分享八卦、發朋友圈或聊音樂', live2dName: '2mic' },
]

export const VALID_EXPRESSION_IDS: ExpressionId[] = EXPRESSIONS.map((e) => e.id)

export function getExpressionMeta(id: ExpressionId): ExpressionMeta {
  return EXPRESSIONS.find((e) => e.id === id) ?? EXPRESSIONS[0]
}
