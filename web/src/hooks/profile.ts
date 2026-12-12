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
        audio: z.string().optional(),
        captions: z.string().optional(),
      }),
    )
    .default({}),
  subtitles: z.record(z.string(), z.number()).default({}),
  language: z.string().default(""),
  sort: z.string().default("recent"),
});
const profile = z.object({ login: z.string(), revision: z.number(), library });
export type Shelf = z.infer<typeof library>;
export function useProfile() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["profile"],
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
  return { shelf: query.data?.library, login: query.data?.login, save };
}
