import { Interview } from "../models/InterviewSchema.js";
import ErrorHandler from "../middlewares/error.js";
import { evaluateAnswer, generateQuestions } from "./aiService.js";
import { buildPaginationMeta, getPagination, getSort } from "./queryService.js";
import { storeChunks } from "./retrievalService.js";

const buildInterviewFilter = (userId, query) => {
  const filter = { user: userId };

  if (query.status) filter.status = query.status;
  if (query.difficulty) filter.difficulty = query.difficulty;
  if (query.interviewType) filter.interviewType = query.interviewType;

  return filter;
};

const getValidatedAnswerPayload = (payload) => {
  const questionIndex = Number(payload?.questionIndex);
  const answer =
    typeof payload?.answer === "string" ? payload.answer.trim() : "";

  if (!Number.isInteger(questionIndex) || questionIndex < 0) {
    throw new ErrorHandler("questionIndex must be a non-negative integer", 400);
  }

  if (!answer) {
    throw new ErrorHandler("Answer is required", 400);
  }

  if (answer.length > 10000) {
    throw new ErrorHandler("Answer must not exceed 10000 characters", 400);
  }

  return {
    questionIndex,
    answer,
  };
};

const calculateOverallScore = (answers = []) => {
  const evaluatedAnswers = answers.filter((answer) => {
    return answer.evaluatedAt && Number.isFinite(answer.score);
  });

  if (evaluatedAnswers.length === 0) {
    return 0;
  }

  const totalScore = evaluatedAnswers.reduce((total, answer) => {
    return total + answer.score;
  }, 0);

  return Math.round(totalScore / evaluatedAnswers.length);
};

const upsertInterviewAnswer = (interview, answerPayload) => {
  const existingAnswerIndex = interview.answers.findIndex((answer) => {
    return answer.questionIndex === answerPayload.questionIndex;
  });

  if (existingAnswerIndex >= 0) {
    interview.answers[existingAnswerIndex] = answerPayload;
    return existingAnswerIndex;
  }

  interview.answers.push(answerPayload);
  return interview.answers.length - 1;
};

const buildInterviewQuestionsText = (interview) => {
  const questions = (interview.questions || [])
    .map((question, index) => {
      return [
        `Question ${index + 1}: ${question.question}`,
        `Category: ${question.category}`,
        `Difficulty: ${question.difficulty}`,
        `Expected Answer: ${question.expectedAnswer || ""}`,
      ].join("\n");
    })
    .join("\n\n");

  return [
    `Interview Role: ${interview.role}`,
    `Company: ${interview.company || "Not specified"}`,
    `Difficulty: ${interview.difficulty}`,
    `Interview Type: ${interview.interviewType}`,
    `Tech Stack: ${(interview.techStack || []).join(", ") || "Not specified"}`,
    questions,
  ]
    .filter(Boolean)
    .join("\n\n");
};

const buildInterviewAnswerText = (interview, answer) => {
  return [
    `Interview Role: ${interview.role}`,
    `Company: ${interview.company || "Not specified"}`,
    `Difficulty: ${interview.difficulty}`,
    `Interview Type: ${interview.interviewType}`,
    `Tech Stack: ${(interview.techStack || []).join(", ") || "Not specified"}`,
    `Question ${answer.questionIndex + 1}: ${answer.question}`,
    `Candidate Answer: ${answer.answer}`,
    `Score: ${answer.score}`,
    `Feedback: ${(answer.feedback || []).join(" ")}`,
    `Rubric: correctness ${answer.rubric?.correctness ?? 0}, communication ${
      answer.rubric?.communication ?? 0
    }, depth ${answer.rubric?.depth ?? 0}, tradeoffs ${
      answer.rubric?.tradeoffs ?? 0
    }, codeQuality ${answer.rubric?.codeQuality ?? 0}`,
  ].join("\n");
};

const storeInterviewChunks = async ({ interview, text, metadata }) => {
  try {
    await storeChunks({
      sourceType: "interview",
      sourceId: interview._id,
      text,
      metadata: {
        userId: interview.user,
        interviewId: interview._id,
        role: interview.role,
        company: interview.company,
        difficulty: interview.difficulty,
        interviewType: interview.interviewType,
        ...metadata,
      },
    });
  } catch (chunkError) {
    console.error("[RAG] Failed to store interview chunks:", chunkError);
  }
};

export const createInterviewService = async (userId, payload) => {
  return await Interview.create({
    ...payload,
    user: userId,
  });
};

export const getUserInterviewsService = async (userId, query) => {
  const { page, limit, skip } = getPagination(query);
  const filter = buildInterviewFilter(userId, query);
  const sort = getSort(query);

  const [interviews, total] = await Promise.all([
    Interview.find(filter).sort(sort).skip(skip).limit(limit),
    Interview.countDocuments(filter),
  ]);

  return {
    interviews,
    pagination: buildPaginationMeta(total, page, limit),
  };
};

export const getInterviewByIdService = async (userId, interviewId) => {
  const interview = await Interview.findOne({
    _id: interviewId,
    user: userId,
  });

  if (!interview) {
    throw new ErrorHandler("Interview not found", 404);
  }

  return interview;
};

export const updateInterviewService = async (userId, interviewId, payload) => {
  const interview = await Interview.findOneAndUpdate(
    {
      _id: interviewId,
      user: userId,
    },
    payload,
    {
      new: true,
      runValidators: true,
    },
  );

  if (!interview) {
    throw new ErrorHandler("Interview not found", 404);
  }

  return interview;
};

export const deleteInterviewService = async (userId, interviewId) => {
  const interview = await Interview.findOneAndDelete({
    _id: interviewId,
    user: userId,
  });

  if (!interview) {
    throw new ErrorHandler("Interview not found", 404);
  }

  return interview;
};

export const generateInterviewQuestionsService = async (
  userId,
  interviewId,
) => {
  const interview = await Interview.findOne({
    _id: interviewId,
    user: userId,
  });

  if (!interview) {
    throw new ErrorHandler("Interview not found", 404);
  }

  const { questions, metadata } = await generateQuestions(interview);

  interview.questions = questions;
  interview.aiMetadata = metadata;

  await interview.save();

  await storeInterviewChunks({
    interview,
    text: buildInterviewQuestionsText(interview),
    metadata: {
      event: "questions-generated",
      questionCount: interview.questions.length,
    },
  });

  return interview;
};

export const submitInterviewAnswerService = async (
  userId,
  interviewId,
  payload,
) => {
  const { questionIndex, answer } = getValidatedAnswerPayload(payload);
  const interview = await Interview.findOne({
    _id: interviewId,
    user: userId,
  });

  if (!interview) {
    throw new ErrorHandler("Interview not found", 404);
  }

  const question = interview.questions[questionIndex];

  if (!question) {
    throw new ErrorHandler("Question index not found", 404);
  }

  const answerPayload = {
    questionIndex,
    question: question.question,
    answer,
    score: 0,
    feedback: [],
    rubric: {
      correctness: 0,
      communication: 0,
      depth: 0,
      tradeoffs: 0,
      codeQuality: 0,
    },
    answeredAt: new Date(),
    evaluatedAt: undefined,
  };

  const answerIndex = upsertInterviewAnswer(interview, answerPayload);
  interview.status =
    interview.status === "scheduled" ? "in-progress" : interview.status;

  await interview.save();

  const evaluation = await evaluateAnswer({
    interview,
    question,
    answer,
  });

  console.log("Evaluation object before save:", evaluation);

  interview.answers[answerIndex] = {
    ...answerPayload,
    score: evaluation.score,
    feedback: evaluation.feedback,
    rubric: evaluation.rubric,
    evaluatedAt: evaluation.metadata.evaluatedAt,
  };

  console.log(
    "Interview answer object after evaluation:",
    interview.answers[answerIndex],
  );
  interview.score = calculateOverallScore(interview.answers);

  await interview.save();

  await storeInterviewChunks({
    interview,
    text: buildInterviewAnswerText(interview, interview.answers[answerIndex]),
    metadata: {
      event: "answer-evaluated",
      questionIndex,
      score: interview.answers[answerIndex].score,
    },
  });

  return {
    interview,
    answer: interview.answers[answerIndex],
  };
};
