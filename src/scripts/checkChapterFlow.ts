import { contractCapture } from './contractResponses.js';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
process.env.LESSON_PASS_SCORE = '50';
const [
  { default: app },
  { env },
  { User },
  { LessonAttempt },
  { LearnerItem },
  { ChapterProgress },
  { Conversation },
  { Chapter },
  { ChapterTranslation },
  { Item },
  { ItemTranslation },
  { Exercise },
  { ExerciseTranslation },
  { buildChallenge },
  { chapterSources },
  { stepScript },
  { buildFeedback, buildConversationFeedback },
] = await Promise.all([
  import('../app.js'),
  import('../config/env.js'),
  import('../models/User.js'),
  import('../models/LessonAttempt.js'),
  import('../models/LearnerItem.js'),
  import('../models/ChapterProgress.js'),
  import('../models/Conversation.js'),
  import('../models/Chapter.js'),
  import('../models/ChapterTranslation.js'),
  import('../models/Item.js'),
  import('../models/ItemTranslation.js'),
  import('../models/Exercise.js'),
  import('../models/ExerciseTranslation.js'),
  import('../content/chapters/build.js'),
  import('../content/chapters/index.js'),
  import('../utils/scripted-lesson.js'),
  import('../services/feedbackService.js'),
]);

function checkScriptedMatching() {
  const mistakes = [
    { slug: 'directions', index: 1, text: 'How much far is it?' },
    { slug: 'introductions', index: 0, text: 'Myself Ravi.' },
    { slug: 'introductions', index: 2, text: 'I stay in Delhi.' },
  ];
  for (const source of chapterSources) {
    const { chat, sentences } = buildChallenge(source.chapter, source.translations.hi!.chapter);
    for (const [turnIndex, turn] of chat.turns.entries()) {
      const target = sentences.find((sentence) => sentence.id === turn.sentenceId)!.text;
      const state = { turnIndex, attempts: 0 };
      for (const reply of [target, ...(turn.alternatives ?? [])]) {
        const result = stepScript(chat, sentences, state, reply);
        assert.equal(result.outcome, 'exact', reply);
        assert.equal(result.check.corrected, '', reply);
        assert.equal(result.state.turnIndex, turnIndex + 1, reply);
      }
    }
    assert(
      chat.turns.some((turn) => turn.alternatives?.length),
      source.chapter.slug,
    );
    for (const { index, text } of mistakes.filter(({ slug }) => slug === source.chapter.slug)) {
      const turn = chat.turns[index];
      const authoring = turn.knownMistakes?.find((mistake) => mistake.wrong === text);
      assert(authoring, text);
      const result = stepScript(chat, sentences, { turnIndex: index, attempts: 0 }, text);
      assert.deepEqual(result.check, {
        outcome: 'close',
        corrected: sentences.find((sentence) => sentence.id === turn.sentenceId)!.text,
        explanation: authoring.explanation,
        mistakeType: authoring.type,
      });
      assert.equal(result.outcome, 'close');
    }
    if (source.chapter.slug === 'directions') {
      const state = { turnIndex: 5, attempts: 0 };
      assert.equal(
        stepScript(chat, sentences, state, 'Pineapple').reply,
        'Sorry, what would you say to thank me?',
      );
      assert.equal(
        stepScript(chat, sentences, state, "Thanks a lot. That's very helpful.").reply,
        "You're welcome, Ravi. Take care!",
      );
    }
    if (source.chapter.slug === 'cafe') {
      const state = { turnIndex: 4, attempts: 0 };
      const contextualAnswer = stepScript(
        chat,
        sentences,
        state,
        'How much is it? How many minutes will that take?',
      );
      assert.equal(contextualAnswer.outcome, 'exact');
      const priceError = stepScript(chat, sentences, state, 'How many?');
      assert.equal(priceError.outcome, 'close');
      assert.equal(
        priceError.check.explanation,
        'Use "how much" for a price. "How many" is for things you can count.',
      );
    }
    if (source.chapter.slug === 'introductions') {
      const turn = chat.turns[5];
      assert(turn);
      for (const answer of ['Same to you.', 'Me also.']) {
        const result = stepScript(chat, sentences, { turnIndex: 5, attempts: 0 }, answer);
        const mistake = turn.knownMistakes?.find((row) => row.wrong === answer);
        assert(mistake);
        assert.equal(result.outcome, 'close');
        assert.equal(result.check.explanation, mistake.explanation);
      }
    }
  }
  console.log(
    'Scripted matcher passed: authored mistakes take precedence and all accepted replies score exact.',
  );
}

const capture = contractCapture('flow');

async function run() {
  checkScriptedMatching();
  const historicalFeedback = await buildConversationFeedback(
    {
      lessonId: new mongoose.Types.ObjectId(),
      messages: [{ role: 'user', text: 'The saved phrase.' }],
      durationSec: 1,
      playedScript: { sentences: [{ id: 'saved', text: 'The saved phrase.' }] },
    },
    'removed-chapter',
  );
  assert.deepEqual(historicalFeedback.targetPhrases, {
    used: ['The saved phrase.'],
    missed: [],
  });
  const testDatabase = `jcf_${process.pid}_${Date.now().toString(36)}`;
  await mongoose.connect(env.MONGODB_URI, {
    dbName: testDatabase,
    autoCreate: false,
    autoIndex: false,
    serverSelectionTimeoutMS: 5000,
    monitorCommands: true,
  });
  let recording: string[] | undefined;
  let server: ReturnType<typeof app.listen> | undefined;
  let ownsDatabase = false;
  try {
    assert.equal((await mongoose.connection.db!.listCollections().toArray()).length, 0);
    ownsDatabase = true;
    await ChapterProgress.createIndexes();
    for (const source of chapterSources) {
      const chapter = await Chapter.create({ ...source.chapter, version: 'flow-fixture' });
      for (const tr of Object.values(source.translations))
        await ChapterTranslation.create({
          chapterId: chapter._id,
          lang: tr.lang,
          data: tr.chapter,
        });
      for (const def of source.items) {
        const item = await Item.create(def);
        for (const tr of Object.values(source.translations))
          await ItemTranslation.create({ item: item._id, lang: tr.lang, text: tr.items[def.slug] });
      }
      for (const def of source.exercises) {
        const exercise = await Exercise.create(def);
        for (const tr of Object.values(source.translations))
          await ExerciseTranslation.create({
            exerciseId: exercise._id,
            lang: tr.lang,
            data: tr.exercises[def.slug],
          });
      }
    }
    mongoose.connection.getClient().on('commandStarted', (event) => {
      if (recording)
        recording.push(
          `${event.commandName}:${String(event.command.update ?? event.command.find ?? event.command.insert ?? '')}`,
        );
    });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/api`;
    const other = await User.create({
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
      placement: { selfReported: 'beginner' },
    });
    const testoutUser = await User.create({
      settings: { unlockAll: true },
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
      placement: { selfReported: 'beginner' },
    });
    async function request(
      userId: mongoose.Types.ObjectId | undefined,
      path: string,
      method = 'GET',
      body?: unknown,
    ) {
      recording = [];
      const response = await fetch(base + path, {
        method,
        headers: {
          ...(userId ? { 'x-user-id': userId.toString() } : {}),
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const operations = recording ?? [];
      const result = {
        status: response.status,
        body: response.headers.get('content-type')?.includes('application/json')
          ? capture.record(path, (await response.json()) as Record<string, unknown>)
          : {},
        commands: operations,
      };
      recording = undefined;
      if (
        path.includes('/attempts') ||
        path.includes('/progress') ||
        path.includes('/conversations') ||
        path === '/chapters'
      ) {
        console.log(
          `${method} ${path.replace(/\/[a-f0-9]{24}/g, '/:id')}: ${operations.length} DB commands (${operations.join(', ')})`,
        );
      }
      return result;
    }
    const onboarded = await request(undefined, '/onboarding', 'POST', {
      name: 'Step 7 Flow Check',
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
    });
    assert.equal(onboarded.status, 201);
    assert.deepEqual(Object.keys(onboarded.body).sort(), [
      'chapterAvailable',
      'recommendedChapterLesson',
      'user',
      'userId',
    ]);
    const user = { _id: new mongoose.Types.ObjectId(onboarded.body.userId as string) };
    const beforePlacement = await request(user._id, '/home');
    assert.equal(beforePlacement.status, 200);
    assert.equal(beforePlacement.body.placementDone, false);
    const plan = await request(user._id, '/placement');
    assert.equal(plan.status, 200);
    const items = plan.body.items as { id: string; tier: number }[];
    assert(items.length > 0);
    const placement = await request(user._id, '/placement/result', 'POST', {
      answers: items.map((item) => ({ itemId: item.id, passed: item.tier === 1 })),
      sample: 'Hello, my name is Asha.',
    });
    assert.equal(placement.status, 200);
    assert.equal(placement.body.level, 'beginner');
    assert.equal((await request(user._id, '/home')).body.placementDone, true);
    console.log('Onboarding and placement passed for a throwaway learner.');
    const list = await request(user._id, '/chapters');
    assert.equal(list.status, 200);
    const chapters = list.body as unknown as {
      slug: string;
      completed: boolean;
      testedOut: boolean;
      lessons: { order: number; status: string; role: string }[];
    }[];
    const chapter = chapters.find((row) => row.lessons.length >= 4);
    assert(chapter, 'Seed a chapter before running this check');
    assert.equal(chapter.lessons[0].status, 'available');
    assert.equal(chapter.lessons[1].status, 'locked');
    assert.equal(chapter.lessons.at(-1)?.status, 'locked');
    const first = `/chapters/${chapter.slug}/lessons/${chapter.lessons[0].order}`;
    assert.equal(
      (
        await request(
          user._id,
          `/chapters/${chapter.slug}/lessons/${chapter.lessons[1].order}/attempts`,
          'POST',
        )
      ).status,
      403,
    );
    const started = await request(user._id, `${first}/attempts`, 'POST');
    assert.equal(started.status, 201);
    const replay = await request(user._id, `${first}/attempts`, 'POST');
    assert.equal(replay.status, 201);
    assert.notEqual(replay.body.attemptId, started.body.attemptId);
    const attemptId = started.body.attemptId as string;
    const lesson = started.body.lesson as {
      meta: { picks: { exerciseSlug: string; itemSlugs: string[] }[] };
      stages: { id: string; exercises: { id: string; type: string }[] }[];
    };
    const stored = await LessonAttempt.findById(attemptId).lean();
    assert(stored?.chapterSnapshot?.length);
    assert.deepEqual(stored.chapterLesson, lesson);
    const multi = lesson.meta.picks.find((pick) => pick.itemSlugs.length > 1);
    assert(multi, 'Expected a multi-item generated exercise');
    const exercises = lesson.stages.flatMap((stage) => stage.exercises);
    const target = exercises.find((exercise) => exercise.id === multi.exerciseSlug)!;
    const wrong = ['speak', 'reply_speak'].includes(target.type) ? 'missed' : 'wrong';
    const firstResult = await request(user._id, `/attempts/${attemptId}/results`, 'POST', {
      exerciseId: target.id,
      result: wrong,
    });
    assert.equal(firstResult.status, 200);
    assert.equal(firstResult.body.recorded, true);
    assert.equal(
      firstResult.commands.filter((command) => command === 'update:learneritems').length,
      1,
      'One bulk write updates every item',
    );
    const before = await LearnerItem.find({
      userId: user._id,
      itemSlug: { $in: multi.itemSlugs },
    }).lean();
    assert.equal(before.length, multi.itemSlugs.length);
    assert(before.every((item) => item.wrong === 1 && item.strength === 0));
    const duplicate = await request(user._id, `/attempts/${attemptId}/results`, 'POST', {
      exerciseId: target.id,
      result: wrong,
    });
    assert.equal(duplicate.body.recorded, false);
    assert.equal(
      duplicate.commands.filter((command) => command === 'update:learneritems').length,
      0,
    );
    assert.equal(
      (
        await request(user._id, `/attempts/${attemptId}/results`, 'POST', {
          exerciseId: 'outside-snapshot',
          result: 'correct',
        })
      ).status,
      400,
    );
    const retry = await request(user._id, `/attempts/${attemptId}/results`, 'POST', {
      exerciseId: target.id,
      result: 'correct',
      retry: true,
    });
    assert.equal(retry.status, 200);
    assert.equal(retry.body.recorded, true);
    const retriedAttempt = await LessonAttempt.findById(attemptId).lean();
    const retriedResult = retriedAttempt?.results.find((result) => result.exerciseId === target.id);
    assert.equal(retriedResult?.result, wrong);
    assert.equal(retriedResult?.retryResult, 'correct');
    const after = await LearnerItem.find({
      userId: user._id,
      itemSlug: { $in: multi.itemSlugs },
    }).lean();
    assert.deepEqual(
      after.map((item) => [item.strength, item.wrong, item.correct]),
      before.map((item) => [item.strength, item.wrong, item.correct]),
    );
    const savedAttempt = await request(user._id, `/attempts/${attemptId}`);
    assert.deepEqual(savedAttempt.body.chapterLesson, lesson);
    for (const exercise of exercises.filter((row) => row.id !== target.id)) {
      const result = ['speak', 'reply_speak'].includes(exercise.type) ? 'said' : 'correct';
      assert.equal(
        (
          await request(user._id, `/attempts/${attemptId}/results`, 'POST', {
            exerciseId: exercise.id,
            result,
          })
        ).status,
        200,
      );
    }
    assert(
      (await LearnerItem.find({ userId: user._id }).lean()).some(
        (item) => item.correct > 0 && item.strength > 0,
      ),
    );
    assert.equal((await request(other._id, `/attempts/${attemptId}`)).status, 404);
    assert.equal(
      (
        await request(other._id, `/attempts/${attemptId}/results`, 'POST', {
          exerciseId: target.id,
          result: wrong,
        })
      ).status,
      404,
    );
    assert.equal(
      (await request(user._id, `/attempts/${attemptId}/complete`, 'POST', { bestStreak: 2 }))
        .status,
      200,
    );
    const parts = [
      {
        weight: 0.14,
        rows:
          lesson.stages
            .find((stage) => stage.id === 'words')
            ?.exercises.filter((exercise) => !['speak', 'reply_speak'].includes(exercise.type)) ??
          [],
      },
      {
        weight: 0.25,
        rows:
          lesson.stages
            .find((stage) => stage.id === 'sentences')
            ?.exercises.filter((exercise) => !['speak', 'reply_speak'].includes(exercise.type)) ??
          [],
      },
      {
        weight: 0.21,
        rows: exercises.filter((exercise) => ['speak', 'reply_speak'].includes(exercise.type)),
      },
    ].filter((part) => part.rows.length > 0);
    const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
    const score = Math.round(
      100 *
        parts.reduce(
          (sum, part) =>
            sum +
            ((part.weight / totalWeight) *
              part.rows.filter((exercise) => exercise.id !== target.id).length) /
              part.rows.length,
          0,
        ),
    );
    assert(score >= env.LESSON_PASS_SCORE);
    assert.equal(
      (await request(user._id, `${first}/progress`, 'POST', { attemptId, score: 0 })).status,
      400,
    );
    const saved = await request(user._id, `${first}/progress`, 'POST', {
      attemptId,
      score,
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.passed, true);
    assert.equal(
      (await request(user._id, `${first}/progress`, 'POST', { attemptId, score: 0 })).body.attempts,
      1,
    );
    async function passAnotherAttempt(learnerId = user._id) {
      const newAttempt = await request(learnerId, `${first}/attempts`, 'POST');
      assert.equal(newAttempt.status, 201);
      const newId = newAttempt.body.attemptId as string;
      const newLesson = newAttempt.body.lesson as typeof lesson;
      const newExercises = newLesson.stages.flatMap((stage) => stage.exercises);
      for (const exercise of newExercises) {
        const result = await request(learnerId, `/attempts/${newId}/results`, 'POST', {
          exerciseId: exercise.id,
          result: ['speak', 'reply_speak'].includes(exercise.type) ? 'said' : 'correct',
        });
        assert.equal(result.status, 200);
        assert.equal(result.body.recorded, true);
      }
      assert.equal(
        (
          await request(learnerId, `/attempts/${newId}/complete`, 'POST', {
            bestStreak: newExercises.length,
          })
        ).status,
        200,
      );
      return newId;
    }
    const concurrentAttempts = await Promise.all([passAnotherAttempt(), passAnotherAttempt()]);
    const concurrentProgress = await Promise.all(
      concurrentAttempts.map((id) =>
        request(user._id, `${first}/progress`, 'POST', { attemptId: id, score: 100 }),
      ),
    );
    assert(concurrentProgress.every((result) => result.status === 200));
    const accumulated = await ChapterProgress.findOne({
      userId: user._id,
      chapterSlug: chapter.slug,
      lessonOrder: chapter.lessons[0].order,
    }).lean();
    assert.equal(accumulated?.attempts, 3);
    assert.equal(accumulated?.bestScore, 100);
    const raceUser = await User.create({
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
      placement: { selfReported: 'beginner' },
    });
    const raceSource = chapterSources.find((source) => source.chapter.slug === chapter.slug)!;
    await LearnerItem.insertMany(
      raceSource.items.map((item) => ({ userId: raceUser._id, itemSlug: item.slug })),
    );
    const raceAttempts = await Promise.all([
      passAnotherAttempt(raceUser._id),
      passAnotherAttempt(raceUser._id),
      passAnotherAttempt(raceUser._id),
    ]);
    const raceProgress = await Promise.all(
      raceAttempts.map((id) =>
        request(raceUser._id, `${first}/progress`, 'POST', { attemptId: id, score: 100 }),
      ),
    );
    assert(raceProgress.every((result) => result.status === 200));
    const racedDocument = await ChapterProgress.findOne({
      userId: raceUser._id,
      chapterSlug: chapter.slug,
      lessonOrder: chapter.lessons[0].order,
    }).lean();
    assert.equal(racedDocument?.attempts, 3);
    assert.equal(racedDocument?.bestScore, 100);
    assert.equal(racedDocument?.attemptIds.length, 3);
    assert.equal(
      (await request(other._id, `${first}/progress`, 'POST', { attemptId, score: 100 })).status,
      404,
    );
    const nextList = await request(user._id, '/chapters');
    const nextChapter = (nextList.body as unknown as typeof chapters).find(
      (row) => row.slug === chapter.slug,
    )!;
    assert.deepEqual(
      (nextList.body as unknown as typeof chapters).flatMap((item) =>
        item.lessons
          .filter((lesson) => lesson.status === 'available')
          .map((lesson) => [item.slug, lesson.role]),
      ),
      [[chapter.slug, 'build']],
    );
    assert.equal((await request(user._id, first)).status, 200);
    const replayAfterPass = await request(user._id, `${first}/attempts`, 'POST');
    assert.equal(replayAfterPass.status, 201);
    const replayRow = await LessonAttempt.findById(replayAfterPass.body.attemptId).orFail();
    await LessonAttempt.updateOne(
      { _id: replayRow._id },
      {
        $set: {
          results: replayRow.chapterSnapshot!.map((exercise) => ({
            exerciseId: exercise.exerciseId,
            stageId: exercise.stageId,
            type: exercise.type,
            result: ['speak', 'reply_speak'].includes(exercise.type ?? '') ? 'missed' : 'wrong',
          })),
          completedAt: new Date(),
        },
      },
    );
    const replayProgress = await request(user._id, `${first}/progress`, 'POST', {
      attemptId: replayAfterPass.body.attemptId,
      score: 0,
    });
    assert.equal(replayProgress.status, 200);
    assert.equal(replayProgress.body.passed, true);
    assert.equal(replayProgress.body.bestScore, 100);

    for (let index = 1; index <= 3; index += 1) {
      const practice = await request(other._id, `${first}/attempts`, 'POST');
      assert.equal(practice.status, 201);
      const practiceId = practice.body.attemptId as string;
      const row = await LessonAttempt.findById(practiceId).lean();
      assert(row?.chapterSnapshot?.length);
      await LessonAttempt.updateOne(
        { _id: practiceId },
        {
          $set: {
            results: row.chapterSnapshot.map((exercise) => ({
              exerciseId: exercise.exerciseId,
              stageId: exercise.stageId,
              type: exercise.type,
              result: ['speak', 'reply_speak'].includes(exercise.type ?? '') ? 'missed' : 'wrong',
            })),
            completedAt: new Date(),
          },
        },
      );
      const progress = await request(other._id, `${first}/progress`, 'POST', {
        attemptId: practiceId,
        score: 0,
      });
      assert.equal(progress.status, 200);
      assert.equal(progress.body.attempts, index);
      assert.equal(progress.body.passed, index === 3);
    }
    const fallbackList = await request(other._id, '/chapters');
    const fallbackChapter = (fallbackList.body as unknown as typeof chapters).find(
      (row) => row.slug === chapter.slug,
    )!;
    assert.equal(fallbackChapter.lessons[1].status, 'available');

    const challengeOrder = chapter.lessons.at(-1)!.order;
    const chapterSlug = chapter.slug;
    const challengePath = `/chapters/${chapterSlug}/lessons/${challengeOrder}`;
    const chapterRow = await Chapter.findOne({ slug: chapter.slug }).lean();
    assert(chapterRow);
    async function finishChallenge(
      challengeUserId: mongoose.Types.ObjectId,
      exactTurns: number,
      closeTurns = 0,
      retryFirstTurn = false,
    ) {
      const started = await request(challengeUserId, `${challengePath}/attempts`, 'POST');
      assert.equal(started.status, 201);
      const challengeAttemptId = started.body.attemptId as string;
      const savedChallenge = await LessonAttempt.findById(challengeAttemptId).lean();
      assert.equal(
        (savedChallenge?.challengeSnapshot as { scoringRule: string }).scoringRule,
        'first_attempt',
      );
      const challengeLesson = started.body.lesson as {
        chapterSlug: string;
        lessonOrder: number;
        meta: { picked: number; role: string };
      };
      assert.equal(challengeLesson.meta.role, 'challenge');
      const legacyStart = await request(challengeUserId, '/conversations', 'POST', {
        lessonId: (await Chapter.findOne({ slug: 'cafe' }))!._id.toString(),
        attemptId: challengeAttemptId,
      });
      assert.equal(legacyStart.status, 404, 'Lesson-ID conversation start is retired');
      assert.equal(
        (
          await request(
            challengeUserId.equals(other._id) ? testoutUser._id : other._id,
            `${challengePath}/conversations`,
            'POST',
            { attemptId: challengeAttemptId },
          )
        ).status,
        400,
      );
      const conversationStart = await request(
        challengeUserId,
        `${challengePath}/conversations`,
        'POST',
        { attemptId: challengeAttemptId },
      );
      assert.equal(conversationStart.status, 201);
      assert.equal(conversationStart.body.attemptId, challengeAttemptId);
      assert.equal(conversationStart.body.chapterSlug, chapterSlug);
      const conversationId = conversationStart.body.conversationId as string;
      assert.equal(
        (
          await request(challengeUserId, `${challengePath}/conversations`, 'POST', {
            attemptId: challengeAttemptId,
          })
        ).status,
        409,
      );
      const active = await request(challengeUserId, `/conversations/${conversationId}`);
      assert.equal(active.body.chapterSlug, chapterSlug);
      assert.equal(active.body.lessonOrder, challengeOrder);
      assert.equal(
        (await request(challengeUserId, `${challengePath}/progress`, 'POST', { conversationId }))
          .status,
        400,
      );
      const submittedMessages = Array.from(
        { length: challengeLesson.meta.picked },
        (_, turnIndex) => ({
          role: 'user',
          text: `Answer ${turnIndex}`,
          turnIndex,
          outcome:
            turnIndex < exactTurns
              ? 'exact'
              : turnIndex < exactTurns + closeTurns
                ? 'close'
                : 'off',
          createdAt: new Date(),
        }),
      );
      if (retryFirstTurn) {
        submittedMessages[0]!.outcome = 'off';
        submittedMessages.splice(1, 0, {
          role: 'user',
          text: 'Corrected first answer',
          turnIndex: 0,
          outcome: 'exact',
          createdAt: new Date(),
        });
      }
      await Conversation.updateOne(
        { _id: conversationId },
        {
          $push: {
            messages: {
              $each: submittedMessages,
            },
          },
          $set: { status: 'completed', endedAt: new Date(), durationSec: 1 },
        },
      );
      const result = await request(challengeUserId, `${challengePath}/progress`, 'POST', {
        conversationId,
      });
      assert.equal(result.status, 200);
      assert.equal(
        result.body.score,
        Math.round(
          (100 * (exactTurns - (retryFirstTurn ? 1 : 0) + 0.7 * closeTurns)) /
            challengeLesson.meta.picked,
        ),
      );
      const repeated = await request(challengeUserId, `${challengePath}/progress`, 'POST', {
        conversationId,
      });
      assert.equal(repeated.status, 200);
      assert.equal(repeated.body.attempts, 1);
      assert.equal(repeated.body.newlyPassed, false);
      assert.equal(
        (
          await request(
            challengeUserId.equals(other._id) ? testoutUser._id : other._id,
            `${challengePath}/progress`,
            'POST',
            { conversationId },
          )
        ).status,
        404,
      );
      return result.body;
    }
    assert.equal(
      (
        await request(other._id, '/users/me', 'PATCH', {
          settings: { unlockAll: true },
        })
      ).status,
      200,
    );
    const passing = await finishChallenge(other._id, 3, 1);
    assert(
      (passing.score as number) >= env.LESSON_PASS_SCORE &&
        (passing.score as number) < chapterRow.testOutScore,
    );
    assert.equal(passing.passed, true);
    assert.equal(passing.testedOut, false);
    assert.equal(passing.completed, false);
    const testout = await finishChallenge(testoutUser._id, 5);
    assert((testout.score as number) >= chapterRow.testOutScore);
    assert.equal(testout.passed, true);
    assert.equal(testout.testedOut, true);
    assert.equal(testout.completed, true);
    const testoutRows = await ChapterProgress.find({
      userId: testoutUser._id,
      chapterSlug: chapter.slug,
    }).lean();
    assert.equal(testoutRows.length, 1);
    assert.equal(testoutRows[0].lessonOrder, challengeOrder);
    assert.equal(
      (
        await request(testoutUser._id, '/users/me', 'PATCH', {
          settings: { unlockAll: false },
        })
      ).status,
      200,
    );
    const testoutList = await request(testoutUser._id, '/chapters');
    const completedChapter = (testoutList.body as unknown as typeof chapters).find(
      (row) => row.slug === chapterSlug,
    )!;
    assert.equal(completedChapter.completed, true);
    assert.equal(completedChapter.testedOut, true);
    assert(completedChapter.lessons.slice(0, -1).every((row) => row.status === 'locked'));
    const exactUser = await User.create({
      settings: { unlockAll: true },
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
      placement: { selfReported: 'beginner' },
    });
    const retriedChallenge = await finishChallenge(exactUser._id, 4, 0, true);
    assert.equal(retriedChallenge.score, 50);
    const mistakeUser = await User.create({
      settings: { unlockAll: true },
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
      placement: { selfReported: 'beginner' },
    });
    const directionsExactUser = await User.create({
      settings: { unlockAll: true },
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
      placement: { selfReported: 'beginner' },
    });
    const directionsMistakeUser = await User.create({
      settings: { unlockAll: true },
      nativeLanguage: 'hi',
      level: 'beginner',
      goal: 'daily_conversation',
      placement: { selfReported: 'beginner' },
    });
    async function playChallenge(
      slug: string,
      playerId: mongoose.Types.ObjectId,
      knownMistake: boolean,
    ) {
      const source = chapterSources.find((row) => row.chapter.slug === slug)!;
      const dialogue = source.chapter.dialogue!;
      const path = `/chapters/${slug}/lessons/4`;
      const attempt = await request(playerId, `${path}/attempts`, 'POST');
      assert.equal(attempt.status, 201);
      const served = attempt.body.lesson as {
        chapterSlug: string;
        lessonOrder: number;
        meta: { picked: number };
      };
      assert.equal(served.meta.picked, 6);
      assert.equal(served.chapterSlug, slug);
      assert.equal(served.lessonOrder, 4);
      const started = await request(playerId, `${path}/conversations`, 'POST', {
        attemptId: attempt.body.attemptId,
      });
      assert.equal(started.status, 201);
      assert.equal(started.body.chapterSlug, slug);
      assert.equal((started.body.messages as { text: string }[])[0].text, dialogue.turns[0].ai);
      assert(!started.commands.some((command) => command.includes('lessons')));
      console.log(
        `${slug} Challenge start: ${started.commands.length} DB commands (${started.commands.join(', ')}).`,
      );
      const id = started.body.conversationId as string;
      const script = buildChallenge(source.chapter, source.translations.hi!.chapter);
      const detail = await request(playerId, `/conversations/${id}`);
      assert.equal(detail.status, 200);
      assert.deepEqual(
        detail.body.lesson,
        JSON.parse(
          JSON.stringify({
            lang: 'hi',
            title: source.translations.hi!.chapter.lessons['4'].title,
            ...script,
            turnCount: script.chat.turns.length,
            scoringRule: 'first_attempt',
          }),
        ),
      );
      assert.equal(started.body.lang, 'hi');
      assert.equal(
        (started.body.messages as { native: string }[])[0].native,
        script.chat.turns[0].native,
      );
      let expectedState = { turnIndex: 0, attempts: 0 };
      for (const [index, turn] of dialogue.turns.entries()) {
        const mistake =
          slug === 'cafe'
            ? { index: 4, answer: 'How much it is?' }
            : slug === 'directions'
              ? { index: 4, answer: 'It is near by the bank.' }
              : { index: 2, answer: 'I stay in Delhi.' };
        const answer = knownMistake && index === mistake.index ? mistake.answer : turn.target;
        const response = await request(playerId, `/conversations/${id}/turns`, 'POST', {
          text: answer,
        });
        assert.equal(response.status, 200);
        assert(!response.commands.some((command) => command.includes('lessons')));
        {
          const expected = stepScript(script.chat, script.sentences, expectedState, answer);
          expectedState = expected.state;
          assert.equal(response.body.reply, expected.reply);
          assert.equal(
            response.body.native,
            expected.finished
              ? script.chat.closingNative
              : script.chat.turns[expected.state.turnIndex].native,
          );
          assert.equal(response.body.endConversation, expected.finished);
          assert.equal(response.body.revealHint, expected.revealHint);
          assert.equal(response.body.corrected, expected.check.corrected);
          assert.equal(response.body.explanation, expected.check.explanation);
          assert.equal(response.body.mistakeType, expected.check.mistakeType);
          assert.equal(response.body.hasMistake, Boolean(expected.check.corrected));
          assert.deepEqual(response.body.progress, {
            current: Math.min(expected.state.turnIndex + 1, 6),
            total: 6,
          });
        }
        if (knownMistake && answer !== turn.target) {
          assert.equal(response.body.hasMistake, true);
          assert.equal(typeof response.body.corrected, 'string');
          assert((response.body.corrected as string).length > 0);
          assert.equal(
            response.body.explanation,
            slug === 'cafe'
              ? 'In a question, the verb comes before "it": "How much is it?".'
              : slug === 'directions'
                ? 'Say "next to the bank" without "near by".'
                : 'Use "live" for your home: "I live in Delhi".',
          );
        }
        assert.equal(response.body.endConversation, index === 5);
        if (index === 0 && !knownMistake)
          console.log(
            `${slug} sample start/turn: ${JSON.stringify({
              opening: (started.body.messages as { text: string }[])[0].text,
              answer,
              reply: response.body.reply,
              progress: response.body.progress,
              hasMistake: response.body.hasMistake,
            })}`,
          );
      }
      const summary = await request(playerId, `/conversations/${id}/end`, 'POST');
      assert.equal(summary.status, 200);
      assert.equal(summary.body.status, 'completed');
      assert.equal((summary.body.feedback as { userTurns: number }).userTurns, 6);
      {
        const storedConversation = await Conversation.findById(id).lean();
        assert(storedConversation);
        assert.deepEqual(
          summary.body.feedback,
          buildFeedback(
            storedConversation.messages,
            script.sentences.map((sentence) => sentence.text),
            storedConversation.durationSec ?? null,
          ),
        );
      }
      const completedDetail = await request(playerId, `/conversations/${id}`);
      assert.equal(completedDetail.status, 200);
      assert.equal(completedDetail.body.status, 'completed');
      assert.deepEqual(completedDetail.body.lesson, detail.body.lesson);
      for (const message of completedDetail.body.messages as {
        role: string;
        text: string;
        native?: string;
      }[]) {
        if (message.role !== 'ai') continue;
        const turn = script.chat.turns.find((turn) => turn.ai === message.text);
        assert.equal(message.native, turn?.native ?? script.chat.closingNative);
      }
      assert.deepEqual(completedDetail.body.feedback, summary.body.feedback);
      const progress = await request(playerId, `${path}/progress`, 'POST', { conversationId: id });
      assert.equal(progress.status, 200);
      assert.equal(progress.body.score, knownMistake ? 95 : 100);
      assert.equal(progress.body.testedOut, !playerId.equals(user._id));
      assert.equal(progress.body.completed, true);
      console.log(
        `${slug} ${knownMistake ? 'known mistake' : 'exact'}: score ${progress.body.score}, testedOut=${progress.body.testedOut}.`,
      );
    }
    for (const { order, role } of nextChapter.lessons.filter(
      ({ role }) => role === 'build' || role === 'speak',
    )) {
      const path = `/chapters/${chapterSlug}/lessons/${order}`;
      const preview = await request(user._id, path);
      assert.equal(preview.status, 200);
      const started = await request(user._id, `${path}/attempts`, 'POST');
      assert.equal(started.status, 201);
      const attemptId = started.body.attemptId as string;
      const lesson = started.body.lesson as {
        meta: { role: string };
        stages: { exercises: { id: string; type: string }[] }[];
      };
      assert.equal(lesson.meta.role, role);
      const exercises = lesson.stages.flatMap((stage) => stage.exercises);
      assert(exercises.length > 0);
      for (const exercise of exercises) {
        const result = await request(user._id, `/attempts/${attemptId}/results`, 'POST', {
          exerciseId: exercise.id,
          result: ['speak', 'reply_speak'].includes(exercise.type) ? 'said' : 'correct',
        });
        assert.equal(result.status, 200);
        assert.equal(result.body.recorded, true);
      }
      assert.equal(
        (
          await request(user._id, `/attempts/${attemptId}/complete`, 'POST', {
            bestStreak: exercises.length,
          })
        ).status,
        200,
      );
      const progress = await request(user._id, `${path}/progress`, 'POST', {
        attemptId,
        score: 100,
      });
      assert.equal(progress.status, 200);
      assert.equal(progress.body.passed, true);
      console.log(`Completed ${role} through the chapter API.`);
    }
    assert.deepEqual(
      ((await request(user._id, '/chapters')).body as unknown as typeof chapters).flatMap((item) =>
        item.lessons
          .filter((lesson) => lesson.status === 'available')
          .map((lesson) => [item.slug, lesson.role]),
      ),
      [[chapterSlug, 'challenge']],
    );
    await playChallenge(chapterSlug, user._id, false);
    assert.deepEqual(
      ((await request(user._id, '/chapters')).body as unknown as typeof chapters).flatMap((item) =>
        item.lessons
          .filter((lesson) => lesson.status === 'available')
          .map((lesson) => [item.slug, lesson.role]),
      ),
      [['cafe', 'meet']],
    );
    // Age this throwaway learner's memory to exercise spaced review immediately.
    const spacedReview = await LearnerItem.updateMany(
      { userId: user._id },
      { $set: { lastSeenAt: new Date(Date.now() - 8 * 86_400_000) } },
    );
    assert(spacedReview.modifiedCount > 0);
    const due = await request(user._id, '/review');
    assert.equal(due.status, 200);
    assert.equal(due.body.available, true);
    const currentDateNow = Date.now;
    const fixedNow = Date.now();
    Date.now = () => fixedNow;
    try {
      const homeSnapshot = await request(user._id, '/home');
      const reviewSnapshot = await request(user._id, '/review');
      assert.deepEqual(homeSnapshot.body.review, {
        available: reviewSnapshot.body.available,
        dueCount: reviewSnapshot.body.dueCount,
      });
    } finally {
      Date.now = currentDateNow;
    }
    const review = await request(user._id, '/review/attempts', 'POST');
    assert.equal(review.status, 201);
    const reviewId = review.body.attemptId as string;
    for (const exercise of review.body.snapshot as { exerciseId: string; type: string }[]) {
      const result = await request(user._id, `/attempts/${reviewId}/results`, 'POST', {
        exerciseId: exercise.exerciseId,
        result: ['speak', 'reply_speak'].includes(exercise.type) ? 'said' : 'correct',
      });
      assert.equal(result.status, 200);
      assert.equal(result.body.recorded, true);
    }
    assert.equal(
      (await request(user._id, `/attempts/${reviewId}/complete`, 'POST', { bestStreak: 0 })).status,
      200,
    );
    const reviewDetail = await request(user._id, `/attempts/${reviewId}`);
    assert.equal(reviewDetail.status, 200);
    assert.equal(reviewDetail.body.source, 'review');
    assert(
      Array.isArray(reviewDetail.body.reviewItems) && reviewDetail.body.reviewItems.length > 0,
    );
    console.log('Full throwaway learner flow passed through Review.');
    await playChallenge('introductions', exactUser._id, false);
    await playChallenge('introductions', mistakeUser._id, true);
    await playChallenge('cafe', exactUser._id, false);
    await playChallenge('cafe', mistakeUser._id, true);
    await playChallenge('directions', directionsExactUser._id, false);
    await playChallenge('directions', directionsMistakeUser._id, true);
    // Old snapshots keep their English script and scoring, but expose the current field names.
    for (const source of chapterSources) {
      const slug = source.chapter.slug;
      const path = `/chapters/${slug}/lessons/4`;
      const playerId = slug === 'directions' ? directionsExactUser._id : exactUser._id;
      const created = await request(playerId, `${path}/attempts`, 'POST');
      assert.equal(created.status, 201);
      const attemptId = created.body.attemptId as string;
      const saved = await LessonAttempt.findById(attemptId).lean();
      assert(saved);
      const snapshot = structuredClone(saved.challengeSnapshot) as {
        lang?: string;
        chat: {
          closingLine: string;
          closingNative?: string;
          turns: {
            repeat: string;
            native?: string;
            repeatNative?: string;
            hint: { native?: string; hi?: string };
          }[];
        };
      };
      delete snapshot.lang;
      delete snapshot.chat.closingNative;
      const legacyDirectionsRepeat = 'Sorry, which way are you headed?';
      const legacyDirectionsClosing = 'You found it, Ravi. Have a safe trip!';
      if (slug === 'directions') {
        snapshot.chat.turns[0].repeat = legacyDirectionsRepeat;
        snapshot.chat.closingLine = legacyDirectionsClosing;
      }
      for (const turn of snapshot.chat.turns) {
        delete turn.native;
        delete turn.repeatNative;
        turn.hint.hi = turn.hint.native;
        delete turn.hint.native;
      }
      await LessonAttempt.updateOne(
        { _id: attemptId },
        {
          $set: {
            chapterLesson: {
              lessonId: saved.lessonId!.toString(),
              meta: (created.body.lesson as { meta: unknown }).meta,
            },
            challengeSnapshot: snapshot,
          },
        },
      );
      assert.equal((await request(playerId, `/attempts/${attemptId}`)).status, 200);
      const start = await request(playerId, `${path}/conversations`, 'POST', { attemptId });
      assert.equal(start.status, 201);
      const id = start.body.conversationId as string;
      const script = buildChallenge(source.chapter, source.translations.hi!.chapter);
      for (const [index, turn] of script.chat.turns.entries()) {
        for (let retry = 0; retry < 2; retry += 1) {
          const repeated = await request(playerId, `/conversations/${id}/turns`, 'POST', {
            text: 'Pineapple',
          });
          assert.equal(repeated.status, 200);
          assert.equal(
            repeated.body.reply,
            slug === 'directions' && index === 0 ? legacyDirectionsRepeat : turn.repeat,
          );
          assert.equal(repeated.body.native, turn.repeatNative);
        }
        const moved = await request(playerId, `/conversations/${id}/turns`, 'POST', {
          text: 'Pineapple',
        });
        assert.equal(moved.status, 200);
        assert.equal(
          moved.body.native,
          index === script.chat.turns.length - 1
            ? script.chat.closingNative
            : script.chat.turns[index + 1].native,
        );
        if (slug === 'directions' && index === script.chat.turns.length - 1) {
          assert.equal(moved.body.reply, legacyDirectionsClosing);
        }
      }
      // Simulate pre-contract saved messages and played scripts on a resumed conversation.
      await Conversation.updateOne(
        { _id: id },
        {
          $set: {
            playedScript: { ...snapshot, title: 'Saved Challenge', sentences: script.sentences },
          },
          $unset: { 'messages.$[].native': '' },
        },
      );
      const resumed = await request(playerId, `/conversations/${id}`);
      assert.equal(resumed.status, 200);
      if (slug === 'directions') {
        const lesson = resumed.body.lesson as {
          chat: {
            closingLine: string;
            closingNative: string;
            turns: { repeat: string; repeatNative: string }[];
          };
        };
        assert.equal(lesson.chat.closingLine, legacyDirectionsClosing);
        assert.equal(lesson.chat.closingNative, script.chat.closingNative);
        assert.equal(lesson.chat.turns[0].repeat, legacyDirectionsRepeat);
        assert.equal(lesson.chat.turns[0].repeatNative, script.chat.turns[0].repeatNative);
      }
      const messages = resumed.body.messages as { role: string; native?: string }[];
      assert(
        messages.filter((message) => message.role === 'ai').every((message) => message.native),
      );
    }
    console.log(
      'Chapter flow passed: snapshot, batched memory, retry, idempotency, ownership and three scripted Challenges.',
    );
  } finally {
    const cleanupErrors: unknown[] = [];
    if (server) {
      try {
        await new Promise<void>((resolve, reject) =>
          server!.close((error) => (error ? reject(error) : resolve())),
        );
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    if (ownsDatabase) {
      try {
        assert.equal(mongoose.connection.name, testDatabase);
        await mongoose.connection.dropDatabase();
        console.log('Deleted the isolated chapter flow test database.');
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    try {
      await mongoose.disconnect();
    } catch (error) {
      cleanupErrors.push(error);
    }
    if (cleanupErrors.length > 0) {
      console.error('Chapter flow cleanup failed.', cleanupErrors);
      process.exitCode = 1;
    }
  }
}

run()
  .then(() => capture.finish())
  .catch((error: unknown) => {
    console.error('Chapter flow check failed.', error);
    process.exitCode = 1;
  });
