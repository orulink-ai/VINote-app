import {
  distinctSpeakerSamples,
  extractTranscriptNameSuggestions,
  replaceSpeakerInMarkdown,
} from '../src/lib/meetingSpeakers'

test('distinctSpeakerSamples selects the longest clear turn per speaker in numeric order', () => {
  const samples = distinctSpeakerSamples([
    { start: 0, end: 2, speakerId: 'speaker_2' },
    { start: 10, end: 25, speakerId: 'speaker_2' },
    { start: 3, end: 8, speakerId: 'speaker_1' },
    { start: 26, end: 30, speakerId: 'speaker_overlap' },
  ])
  expect(samples).toEqual([
    { speakerId: 'speaker_1', sampleStart: 3 },
    { speakerId: 'speaker_2', sampleStart: 10 },
  ])
})

test('replaceSpeakerInMarkdown replaces 说话人 1 without corrupting 说话人 10', () => {
  const md = '## 结论\n- 说话人 1 确认方案\n- 说话人10补充风险\n- 说话人1跟进上线'
  expect(replaceSpeakerInMarkdown(md, 'speaker_1', '阳晓冰')).toBe(
    '## 结论\n- 阳晓冰 确认方案\n- 说话人10补充风险\n- 阳晓冰跟进上线',
  )
})

test('extractTranscriptNameSuggestions captures self-intro and callout names', () => {
  expect(extractTranscriptNameSuggestions('大家好，我是王五。接下来请赵六同步一下进度。')).toEqual([
    '王五',
    '赵六',
  ])
})
