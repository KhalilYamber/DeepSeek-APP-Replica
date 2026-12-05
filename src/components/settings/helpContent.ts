import type { SettingsHelpTopic } from './settingsHelpState.js'

/**
 * 设置页四个问号的正文。
 *
 * 刻意不放进 i18n 词表：词表按行管理短句，这里是大段科普，排版单位是段落与列表，
 * 两者的维护节奏不同。中文是定稿（逐字）；英文按同等信息量翻译。
 * 文案按应用的实际行为写（Pro + 关闭思考才发采样字段、温度滑杆 0–2、Top P 滑杆 0.05–1、
 * 四档思考深度），改行为时要回来同步。
 */
export type HelpBlock = {
  /** 小标题；总述段不写 */
  heading?: string
  /** 段落，按顺序排 */
  paragraphs?: string[]
  /** 列表项 */
  bullets?: string[]
}

export type HelpContent = HelpBlock[]

export const zh: Record<SettingsHelpTopic, HelpContent> = {
  sampling: [
    {
      paragraphs: [
        '你可以把 AI 写回答，想成一场“文字接龙”：每写出一小段，它都会继续选择接下来写什么，逐步组成完整的回答。',
        '同一个意思，往往有很多种表达。例如，夸一块蛋糕，可以说“很好吃”，也可以说“香甜松软”。“采样”就是从这些可能的表达中做选择；“采样参数”就是调整选择方式的设置。',
        '这里的“温度”和“Top P”，都会影响回答是更稳定、集中，还是更多样、灵活。所以，同一个问题，即使设置相同，AI 的回答也可能略有不同。',
        '怎么用：第一次使用，保持默认即可。觉得回答太重复，或者太容易跑偏时，再尝试调整。这些设置主要影响生成方式，不能直接增加 AI 的知识。',
      ],
    },
  ],
  thinking: [
    {
      paragraphs: [
        '你可以把它理解成：让 AI 在交答案前，花多少功夫“打草稿”。',
        '例如，“帮我想一句问候语”通常不需要复杂推敲；而“比较几个方案，考虑预算、时间和各自的限制”，就可能需要拆分问题、反复比较。思考深度较高时，支持这项功能的模型通常会投入更多计算来处理这些步骤。',
      ],
    },
    {
      bullets: [
        '较低：回答通常更快，适合日常聊天、简单改写等任务。',
        '较高：更适合需要多步分析的问题，但等待时间可能更长，也可能消耗更多额度。',
      ],
    },
    {
      paragraphs: [
        '怎么用：日常使用先保持默认。遇到复杂计算、方案比较等问题，再考虑调高。投入更多思考有时能改善结果，但仍可能出现判断错误。具体效果取决于所用模型是否支持。',
      ],
    },
  ],
  temperature: [
    {
      paragraphs: [
        '这里的“温度”，可以理解成 AI 选择表达时的灵活程度。',
        '想象你让 AI 写一句生日祝福：温度较低时，它更倾向于选择常见、稳妥的表达；温度较高时，不那么常见的表达也更有机会被选中，回答可能更有变化。',
      ],
    },
    {
      bullets: [
        '调低：同类问题的回答通常更接近，适合整理资料、提取信息、按固定格式输出。',
        '调高：措辞和内容走向可能更多样，适合想标题、编故事、寻找创意，也可能更容易偏离要求。',
      ],
    },
    {
      paragraphs: [
        '怎么用：先保持默认。如果回答变化太大，可以稍微调低；如果总是重复类似表达，可以稍微调高。每次小幅调整，更容易看出区别。温度主要改变选择方式，较低的温度也不能保证事实正确。',
      ],
    },
  ],
  topP: [
    {
      paragraphs: [
        'Top P 可以理解成：每次选择接下来写什么时，给 AI 留多宽的“候选名单”。',
        'AI 会给不同的候选内容分配选择概率。Top P 会从概率最高的候选开始保留，直到它们的概率加起来达到设定值。',
        '举个简化的例子：假设四个候选内容的概率分别是 50%、30%、15%、5%。Top P 设为 0.8 时，通常会保留前两个，因为它们加起来已经达到 80%；后两个就暂时不参与这次选择。',
      ],
    },
    {
      bullets: ['调低：候选范围通常更小，回答更集中。', '调高：允许更多候选参与，回答可能更多样。'],
    },
    {
      paragraphs: [
        '怎么用：新手保持默认即可。如果想改变回答风格，建议先只调整温度，方便观察效果。两者的区别是：温度调整各个候选被选中的机会，Top P 调整哪些候选能进入名单。',
      ],
    },
  ],
}

export const en: Record<SettingsHelpTopic, HelpContent> = {
  sampling: [
    {
      paragraphs: [
        'Think of an AI writing an answer as a word-by-word relay: after each short stretch it again chooses what to write next, building the answer up piece by piece.',
        'The same idea usually has many forms. To praise a piece of cake you can say “it is tasty” or “it is sweet and fluffy”. Sampling is choosing among those possible wordings; the sampling settings change how that choice is made.',
        'Both Temperature and Top P here affect whether answers stay steady and focused or become more varied and flexible. That is why the same question, even with the same settings, can get a slightly different answer.',
        'How to use: keep the default at first. Try adjusting only when answers feel repetitive or drift off topic. These settings shape how the answer is generated; they do not add knowledge to the model.',
      ],
    },
  ],
  thinking: [
    {
      paragraphs: [
        'Think of it as how much effort the AI spends drafting before it hands in the answer.',
        'For example, “think of a greeting line” usually needs little work, while “compare a few plans against budget, time and their constraints” may need the problem broken down and compared repeatedly. With a higher thinking depth, models that support it usually invest more computation in those steps.',
      ],
    },
    {
      bullets: [
        'Lower: answers are usually faster, good for everyday chat and simple rewriting.',
        'Higher: better for problems that need multi-step analysis, but you may wait longer and may use more quota.',
      ],
    },
    {
      paragraphs: [
        'How to use: keep the default for everyday use; raise it for hard calculations or comparing plans. More thinking can improve results but mistakes are still possible. The actual effect depends on whether the model supports it.',
      ],
    },
  ],
  temperature: [
    {
      paragraphs: [
        'Temperature here is the freedom the AI has when choosing wording.',
        'Imagine asking for a birthday wish: at low temperature it leans on common, safe phrasing; at high temperature less common phrasing also gets picked more often, so answers may vary more.',
      ],
    },
    {
      bullets: [
        'Lower: answers to similar questions stay closer to each other; good for organizing material, extracting information and fixed formats.',
        'Higher: wording and direction may vary more; good for headlines, stories and ideas, and easier to drift away from the request.',
      ],
    },
    {
      paragraphs: [
        'How to use: start with the default. If answers vary too much, lower it slightly; if similar phrasing keeps repeating, raise it slightly. Small steps make the difference easier to see. Temperature changes the selection method; a low value still does not guarantee factual correctness.',
      ],
    },
  ],
  topP: [
    {
      paragraphs: [
        'Top P is how wide a shortlist of candidates the AI keeps each time it chooses what to write next.',
        'The AI gives each candidate a probability. Top P keeps candidates starting from the most probable until their probabilities add up to the set value.',
        'A simplified example: suppose four candidates have probabilities of 50%, 30%, 15% and 5%. With Top P at 0.8, the first two are usually kept because they already add up to 80%; the other two sit out this choice.',
      ],
    },
    {
      bullets: [
        'Lower: the candidate pool is usually smaller and answers are more focused.',
        'Higher: more candidates are allowed, so answers may vary more.',
      ],
    },
    {
      paragraphs: [
        'How to use: beginners can keep the default. To change the style of answers, adjust temperature first so the effect is easier to observe. The difference is: temperature changes each candidate’s chance of being picked; Top P changes which candidates make the shortlist.',
      ],
    },
  ],
}
