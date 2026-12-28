export interface PresetPrompt {
  id: string
  label: string
  blurb: string
  text: string
}

export const PRESETS: PresetPrompt[] = [
  {
    id: 'executive',
    label: 'Executive Focus Stack',
    blurb: 'Coffee, deep work, and a clean evening landing',
    text: "I wake at 6:30am, coffee at 7:00am, breakfast at 7:30am, deep work from 8:30 to 11:30, lunch at 12:30pm, dinner at 7:00pm, and bed at 10:30pm. I take 200mg L-Theanine with coffee, 100mg caffeine if the morning is heavy, 500mg Lion's Mane, 5g creatine, omega-3 with breakfast, vitamin D3 + K2 with breakfast, and 200mg magnesium glycinate before bed.",
  },
  {
    id: 'recovery',
    label: 'Deep Work & Sleep Recovery',
    blurb: 'Daytime drive plus a fuller night stack',
    text: 'Wake 7:00am, coffee at 7:20am, breakfast 8:00am, deep work 9:00-12:00, lunch 1:00pm, dinner 7:30pm, lights out 11:00pm. Morning: 300mg rhodiola, 300mg alpha-GPC, 200mg L-theanine, creatine 5g. Lunch: fish oil and CoQ10 100mg. Evening: ashwagandha 600mg with dinner, magnesium L-threonate, glycine 3g, and 50mg apigenin before bed.',
  },
  {
    id: 'starter',
    label: 'Minimalist Starter Stack',
    blurb: 'Three reliable staples for a first routine',
    text: 'I get up at 7:15am, have coffee around 7:30, eat breakfast at 8, lunch at 12:45, dinner at 6:45pm, and try to sleep by 10:45pm. Daily stack is creatine 5g, omega-3 with breakfast, and magnesium glycinate 200mg about 45 minutes before bed.',
  },
]
