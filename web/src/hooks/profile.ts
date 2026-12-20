import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "../api/client";

const strings = z.array(z.string());
const library = z.object({
  favorites: strings.default([]),
  collections: z.record(z.string(), strings).default({}),
  queue: z
    .array(z.object({ hash: z.string(), index: z.number(), title: z.string() }))
    .default([]),
  filters: z.record(z.string(), z.record(z.string(), z.string())).default({}),
  series: z
    .record(
      z.string(),
      z.object({
        remember: z.boolean().optional(),
        audio: z.string().optional(),
        captions: z.string().optional(),
        group: z.string().optional(),
        openingStart: z.number().optional(),
        openingEnd: z.number().optional(),
        credits: z.number().optional(),
      }),
    )
    .default({}),
  timing: z
    .record(
      z.string(),
      z.object({
        at: z.number(),
        delay: z.number().min(-12).max(12),
        score: z.number().min(0).max(1),
      }),
    )
    .default({}),
  subtitles: z.record(z.string(), z.number()).default({}),
  language: z.string().default(""),
  autoCaptionLanguage: z.string().max(5).optional(),
  autoCaptionSource: z.enum(["subdl", "opensubtitles", ""]).optional(),
  sort: z.string().default("recent"),
});
const profile = z.object({
  login: z.string(),
  revision: z.number(),
  captionChoices: z
    .record(z.string(), z.object({ id: z.string(), name: z.string() }))
    .nullish(),
  library,
});
export type Shelf = z.infer<typeof library>;
export function useProfile(enabled = true) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["profile"],
    enabled,
    queryFn: async ({ signal }) =>
      profile.parse(await api.get("/flow/profile", signal)),
    staleTime: 15000,
    retry: false,
  });
  const save = useMutation({
    scope: { id: "profile" },
    mutationFn: async (change: Partial<Shelf>) => {
      const data = query.data;
      if (!data) throw new Error("Profile unavailable");
      return profile.parse(
        await api.post("/flow/profile", {
          revision: data.revision,
          library: { ...data.library, ...change },
        }),
      );
    },
    onSuccess: (data) => {
      client.setQueryData(["profile"], data);
      void client.invalidateQueries({ queryKey: ["library"] });
    },
    onError: () => {
      void query.refetch();
    },
  });
  const choose = useMutation({
    scope: { id: "profile" },
    mutationFn: async ({
      hash,
      index,
      ...entry
    }: {
      hash: string;
      index: number;
      name?: string;
      text?: string;
      clear?: boolean;
    }) => {
      const data = query.data;
      if (!data) throw new Error("Profile unavailable");
      return profile.parse(
        await api.post(
          "/flow/v1/captions/choice?" +
            new URLSearchParams({ hash, index: String(index) }),
          { revision: data.revision, ...entry },
        ),
      );
    },
    onSuccess: (data) => client.setQueryData(["profile"], data),
    onError: () => {
      void query.refetch();
    },
  });
  return {
    choices: query.data?.captionChoices,
    choose,
    shelf: query.data?.library,
    login: query.data?.login,
    save,
  };
}
