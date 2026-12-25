"use client";

import { track } from "@/lib/analytics/client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { getMessages } from "@/i18n";
import { PageShell, Card, Button, AppLoading, ProgressBar, Reveal, UnlockCelebration } from "@/components/ui";
import { useAuthGate } from "@/lib/useAuthGate";
import { getTrackNiche, type Niche } from "@/lib/scenario";
import {
  LESSON_PASS_SCORE,
  QUIZ_PASS,
  unitOf,
  findLesson,
  isLessonUnlocked,
  lessonProgress,
  nextLesson,
  lessonTrainerHref,
  recordQuizResult,
  type LessonProgress,
} from "@/lib/curriculum";

const t = getMessages();

interface QuizItem {
  q: string;
  options: string[];
  answer: number;
  why: string;
}
interface LessonText {
  title: string;
  desc: string;
  tips?: string[];
  example?: { bad: string; good: string };
  quiz?: QuizItem[];
}
const LT = t.dars.lessons as Record<string, LessonText>;

function Quiz({ items, onDone }: { items: QuizItem[]; onDone: (correct: number) => void }) {
  const [picked, setPicked] = useState<(number | null)[]>(() => items.map(() => null));
  const [checked, setChecked] = useState(false);
  const correct = picked.filter((p, i) => p === items[i].answer).length;

  return (
    <div className="flex flex-col gap-5">
      {items.map((item, i) => (
        <div key={i} className="flex flex-col gap-2">
          <p className="font-semibold">
            {i + 1}. {item.q}
          </p>
          <div className="flex flex-col gap-2">
            {item.options.map((opt, j) => {
              const isPicked = picked[i] === j;
              const isRight = j === item.answer;
              const tone = !checked
                ? isPicked
                  ? "border-foreground bg-foreground/[.04]"
                  : "border-border"
                : isRight
                  ? "border-[color:var(--good)] bg-[color:var(--accent-soft,transparent)]"
                  : isPicked
                    ? "border-[color:var(--bad)]"
                    : "border-border opacity-60";
              return (
                <button
                  key={j}
                  type="button"
                  disabled={checked}
                  onClick={() => setPicked((p) => p.map((v, k) => (k === i ? j : v)))}
                  className={`rounded-xl border px-4 py-3 text-left text-[15px] transition ${tone}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          {checked && (
            <p className="text-sm text-muted">
              {picked[i] === item.answer ? t.dars.quizCorrect : t.dars.quizWrong} {item.why}
            </p>
          )}
        </div>
      ))}
      {!checked ? (
        <Button
          disabled={picked.some((p) => p === null)}
          onClick={() => {
            setChecked(true);
            onDone(correct);
          }}
        >
          {t.dars.quizCheck}
        </Button>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p className="font-semibold">
            {t.dars.quizResult}: {correct}/{items.length}
          </p>
          <Button
            variant="ghost"
            onClick={() => {
              setPicked(items.map(() => null));
              setChecked(false);
            }}
          >
            {t.dars.quizRetry}
          </Button>
        </div>
      )}
    </div>
  );
}

export default function LessonPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";
  const ready = useAuthGate(`/dars/${id}`);
  const lesson = findLesson(id);
  const [progress, setProgress] = useState<LessonProgress | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [trackNiche, setTrackNicheState] = useState<Niche | null>(null);

  useEffect(() => {
    if (!ready || !lesson) return;
    setProgress(lessonProgress(lesson.id));
    setUnlocked(isLessonUnlocked(lesson.id));
    setTrackNicheState(getTrackNiche());
    track("lesson_opened", { lesson: lesson.id, unit: unitOf(lesson.id)?.id, niche: getTrackNiche()?.key });
  }, [ready, lesson]);

  if (!ready) return <AppLoading />;
  if (!lesson) {
    return (
      <PageShell title={t.dars.notFound}>
        <Button href="/dars" variant="ghost">
          {t.dars.backToCourse}
        </Button>
      </PageShell>
    );
  }

  const text = LT[lesson.id] ?? { title: lesson.id, desc: "" };
  const exam = lesson.kind === "exam";
  const quizOk = exam || (progress?.quiz ?? 0) >= QUIZ_PASS;
  const next = nextLesson(lesson.id);

  if (!unlocked) {
    return (
      <PageShell title={text.title} lead={text.desc}>
        <Card className="flex flex-col items-start gap-3">
          <p>🔒 {t.dars.unlockHint}</p>
          <Button href="/dars" variant="ghost">
            {t.dars.backToCourse}
          </Button>
        </Card>
      </PageShell>
    );
  }

  return (
    <PageShell title={text.title} lead={exam ? t.dars.examDesc : text.desc}>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Link href="/dars" className="text-sm text-muted underline-offset-4 hover:underline">
          ← {t.dars.backToCourse}
        </Link>
        {progress && (
          <div className="w-48">
            <ProgressBar value={progress.completion} max={100} />
          </div>
        )}
        {progress?.passed && <span className="text-sm font-semibold">✓ {t.dars.lessonPassed}</span>}
      </div>
      {progress?.passed && (
        <UnlockCelebration
          storageKey={`lesson_${lesson.id}`}
          title={exam ? t.dars.certificate : t.dars.lessonPassed}
          subtitle={next ? `${t.dars.nextLesson}: ${LT[next.id]?.title ?? next.id}` : undefined}
        />
      )}
      <p className="mb-6 text-sm text-muted">{exam ? t.dars.examDesc : t.dars.passRule}</p>

      <div className="flex flex-col gap-6">
        {!exam && text.tips && (
          <Reveal>
            <Card className="flex flex-col gap-4">
              <h2 className="text-xl font-semibold">{t.dars.stepTheory}</h2>
              <ul className="flex list-disc flex-col gap-2 pl-5">
                {text.tips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
              {text.example && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[color:var(--bad)]/40 p-4">
                    <p className="mb-1 text-xs font-semibold uppercase text-muted">✗ {t.dars.exampleBad}</p>
                    <p>{text.example.bad}</p>
                  </div>
                  <div className="rounded-xl border border-[color:var(--good)] p-4">
                    <p className="mb-1 text-xs font-semibold uppercase text-muted">✓ {t.dars.exampleGood}</p>
                    <p>{text.example.good}</p>
                  </div>
                </div>
              )}
            </Card>
          </Reveal>
        )}

        {!exam && text.quiz && (
          <Reveal delay={0.05}>
            <Card className="flex flex-col gap-4">
              <h2 className="text-xl font-semibold">{t.dars.stepQuiz}</h2>
              {progress && progress.quiz !== null && progress.quiz >= QUIZ_PASS && (
                <p className="text-sm font-semibold">✓ {t.dars.quizPassed} ({progress.quiz}/{text.quiz.length})</p>
              )}
              <Quiz
                items={text.quiz}
                onDone={(c) => {
                  recordQuizResult(lesson.id, c);
                  if (c >= QUIZ_PASS) track("quiz_passed", { lesson: lesson.id, correct: c });
                  setProgress(lessonProgress(lesson.id));
                }}
              />
            </Card>
          </Reveal>
        )}

        <Reveal delay={0.1}>
          <Card className="flex flex-col items-start gap-3">
            <h2 className="text-xl font-semibold">{exam ? t.dars.exam : t.dars.stepPractice}</h2>
            <p className="text-sm text-muted">
              {progress?.score != null
                ? `${t.dars.practiceBest}: ${progress.score}`
                : `${t.dars.practiceNeed} (${LESSON_PASS_SCORE})`}
            </p>
            {quizOk ? (
              <>
                {trackNiche && (
                  <p className="text-xs text-muted">
                    {t.dars.trackActive.replace("{niche}", trackNiche.title)}. {t.dars.trackHint}
                  </p>
                )}
                <Button href={lessonTrainerHref(lesson, trackNiche?.key)}>{t.dars.practiceStart}</Button>
              </>
            ) : (
              <p className="text-sm">{t.dars.quizNeed}</p>
            )}
          </Card>
        </Reveal>

        {progress?.passed && next && (
          <Button href={`/dars/${next.id}`}>
            {t.dars.nextLesson} → {LT[next.id]?.title ?? next.id}
          </Button>
        )}
      </div>
    </PageShell>
  );
}
