// 日本語の入力（IME）で変換している途中のキーか。変換を確定する Enter・候補を選ぶ矢印・変換をやめる Esc を、画面の操作
// （検索を始める・候補を選ぶ・シートを閉じる）にしないために見る（A11Y-02。PC・スマホ）。
// Safari は Enter の keydown より先に compositionend を出す（isComposing が false になる）ので、変換中のキーの番号 229 も見る

/** React のキーの合図（nativeEvent）でも、DOM の KeyboardEvent でも使える */
export function composing(e: { isComposing?: boolean; keyCode?: number; nativeEvent?: { isComposing?: boolean; keyCode?: number } }): boolean {
  return !!(e.isComposing || e.nativeEvent?.isComposing || e.keyCode === 229 || e.nativeEvent?.keyCode === 229);
}
