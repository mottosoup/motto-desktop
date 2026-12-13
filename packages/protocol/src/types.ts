import { z } from "zod";

const hex32 = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
const signature = z.string().regex(/^0x[0-9a-fA-F]{130}$/);
const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const base64url = z.string().regex(/^[A-Za-z0-9_-]+$/);

export const AgentGrantSchema = z.object({
  address,
  hpkePublicKey: base64url,
  keyGrant: base64url,
});

const baseManifest = {
  version: z.literal(1),
  publisher: address,
  chapterId: hex32,
  chapterIndex: z.number().int().nonnegative(),
  title: z.string().min(1),
  content: z.string().min(1),
  contentHash: hex32,
};

export const PaidManifestPayloadSchema = z.object({
  ...baseManifest,
  type: z.literal("motto.chapter.paid"),
  price: z.string().regex(/^[1-9][0-9]*$/),
  plaintextHash: hex32,
  agents: z.array(AgentGrantSchema).min(1).max(10),
});

export const FreeManifestPayloadSchema = z.object({
  ...baseManifest,
  type: z.literal("motto.chapter.free"),
  price: z.literal("0"),
  plaintextHash: hex32.optional(),
  encryption: z.literal("xchacha20poly1305").optional(),
  salt: base64url.optional(),
  iterations: z.number().int().positive().optional(),
  access: z.union([z.literal("default"), z.literal("password")]).optional(),
  passwordScope: z.union([z.literal("chapter"), z.literal("comic")]).optional(),
  comicId: z.string().min(1).max(128).optional(),
});

export const ChapterManifestPayloadSchema = z.discriminatedUnion("type", [
  PaidManifestPayloadSchema,
  FreeManifestPayloadSchema,
]);

export const PaidManifestSchema = PaidManifestPayloadSchema.extend({ signature });
export const FreeManifestSchema = FreeManifestPayloadSchema.extend({ signature });
export const ChapterManifestSchema = z.discriminatedUnion("type", [
  PaidManifestSchema,
  FreeManifestSchema,
]);

export const AgentDescriptorSchema = z.object({
  version: z.literal(1),
  type: z.literal("motto.agent"),
  address,
  hpkePublicKey: base64url,
  maxChapters: z.number().int().positive(),
  maxConcurrentReleases: z.number().int().positive(),
  maxOffersPerHour: z.number().int().positive(),
  availability: z.union([z.literal("always"), z.array(z.boolean()).length(2016)]),
  updatedAt: z.number().int().nonnegative(),
  signature,
});

export const PublisherProfileSchema = z.object({
  version: z.literal(1),
  type: z.literal("motto.publisher"),
  publisher: address,
  handle: z.string().min(1),
  title: z.string().min(1),
  bio: z.string(),
  cover: z.string().min(1),
  signature,
});

export type AgentGrant = z.infer<typeof AgentGrantSchema>;
export type PaidManifestPayload = z.infer<typeof PaidManifestPayloadSchema>;
export type FreeManifestPayload = z.infer<typeof FreeManifestPayloadSchema>;
export type FreeAccess = "default" | "password";
export type PasswordScope = "chapter" | "comic";
export type ChapterManifestPayload = z.infer<typeof ChapterManifestPayloadSchema>;
export type ChapterManifest = z.infer<typeof ChapterManifestSchema>;
export type AgentDescriptor = z.infer<typeof AgentDescriptorSchema>;
export type PublisherProfile = z.infer<typeof PublisherProfileSchema>;
