// Exercise videos: an exercise's own link, else the Exercise Library's video
// for the same exercise. Names are compared loosely, the same way as
// supabase/tools/fill_video_links.sql ("Romanian Deadlifts" = "romanian deadlift").

export const videoKey = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/s\b/g, "");

export function libraryVideos(library: { name: string; video_url: string | null }[]) {
  const m = new Map<string, string>();
  for (const l of library) if (l.video_url && !m.has(videoKey(l.name))) m.set(videoKey(l.name), l.video_url);
  return m;
}

/** Fills a missing video_link from the library. */
export function withVideo<T extends { exercise_name: string; video_link: string | null }>(item: T, videos: Map<string, string>): T {
  return item.video_link ? item : { ...item, video_link: videos.get(videoKey(item.exercise_name)) ?? null };
}
