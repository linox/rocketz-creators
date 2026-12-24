import type {
  CreatorProgram,
  CreatorProgramContent,
  CreatorProgramDashboard,
  CreatorProgramMetricTotals,
} from "@/lib/types";

function totals(rows: CreatorProgramContent[]): CreatorProgramMetricTotals {
  const posts = rows.length;
  const views = rows.reduce((sum, row) => sum + (row.views ?? 0), 0);
  const likes = rows.reduce((sum, row) => sum + (row.likes ?? 0), 0);
  const comments = rows.reduce((sum, row) => sum + (row.comments ?? 0), 0);
  return {
    posts,
    views,
    likes,
    comments,
    engagement: views > 0 ? Math.round(((likes + comments) / views) * 10000) / 100 : null,
  };
}

function captionTags(caption?: string | null): string[] {
  return [...(caption ?? "").matchAll(/#([\p{L}\p{N}_]+)/gu)].map((match) => match[1].toLowerCase());
}

function contentMonth(row: CreatorProgramContent): string | null {
  return row.month || (row.posted_at ? row.posted_at.slice(0, 7) : null);
}

export function programDashboard(program: CreatorProgram): CreatorProgramDashboard {
  if (program.dashboard) return program.dashboard;

  const month = new Date().toISOString().slice(0, 7);
  const memberIds = new Set(program.members.map((row) => row.creator_id));
  const contents = program.contents ?? [];
  const hashtagContents = contents.filter((row) => (row.source || "manual") === "hashtag");
  const tracked = [...new Set(program.levels.flatMap((level) => (level.delivery_mode === "recurring" ? [] : level.hashtags ?? [])))];

  const deliveryLevels = program.levels.map((level) => {
    const members = program.members.filter((member) => member.level_id === level.id);
    const memberIdsAtLevel = new Set(members.map((member) => member.creator_id));
    const monthContents = contents.filter((row) => row.level_id === level.id && row.creator_id && memberIdsAtLevel.has(row.creator_id) && contentMonth(row) === month);
    const levelHashtagContents = contents.filter((row) => row.level_id === level.id);
    const quota = level.monthly_quota || 0;
    const memberRows = members.map((member) => {
      const sent = monthContents.filter((row) => row.creator_id === member.creator_id).length;
      return {
        creator_id: member.creator_id,
        artistic_name: member.artistic_name,
        delivered: sent,
        quota: level.delivery_mode === "recurring" ? 0 : quota,
        posts: contents.filter((row) => row.creator_id === member.creator_id && row.level_id === level.id).length,
      };
    });
    const delivered = level.delivery_mode === "recurring" ? 0 : memberRows.reduce((sum, row) => sum + row.delivered, 0);
    const expected = level.delivery_mode === "recurring" ? 0 : quota * members.length;
    return {
      level_id: level.id,
      name: level.name,
      delivery_mode: level.delivery_mode,
      quota,
      members_count: members.length,
      delivered,
      expected,
      missing: Math.max(0, expected - delivered),
      ...totals(level.delivery_mode === "recurring" ? [] : levelHashtagContents),
      recurring: level.delivery_mode === "recurring"
        ? { planned: 0, in_production: 0, review: 0, approved: 0, published: 0, rejected: 0, posts: 0, views: 0, likes: 0, comments: 0 }
        : null,
      members: memberRows,
      hashtags: level.hashtags ?? [],
    };
  });

  const quotaExpected = deliveryLevels.reduce((sum, row) => sum + (row.delivery_mode === "recurring" ? 0 : row.expected), 0);
  const quotaDelivered = deliveryLevels.reduce((sum, row) => sum + (row.delivery_mode === "recurring" ? 0 : row.delivered), 0);
  const analysisPosts = contents.filter((row) => !row.creator_id || !memberIds.has(row.creator_id)).length;

  return {
    month,
    hashtag: {
      ...totals(hashtagContents),
      linked_posts: hashtagContents.filter((row) => row.creator_id && memberIds.has(row.creator_id)).length,
      analysis_posts: hashtagContents.filter((row) => !row.creator_id || !memberIds.has(row.creator_id)).length,
      by_hashtag: tracked.map((tag) => ({
        tag,
        ...totals(hashtagContents.filter((row) => captionTags(row.caption).includes(tag.toLowerCase()))),
      })),
      top_posts: [...hashtagContents]
        .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
        .slice(0, 8)
        .map((row) => ({
          id: row.id,
          url: row.url,
          caption: row.caption ?? null,
          instagram_handle: row.instagram_handle ?? null,
          artistic_name: row.artistic_name,
          level_id: row.level_id,
          in_program: Boolean(row.creator_id && memberIds.has(row.creator_id)),
          views: row.views ?? 0,
          likes: row.likes ?? 0,
          comments: row.comments ?? 0,
          month: contentMonth(row),
        })),
    },
    delivery: {
      month,
      quota_expected: quotaExpected,
      quota_delivered: quotaDelivered,
      quota_missing: Math.max(0, quotaExpected - quotaDelivered),
      recurring_planned: 0,
      recurring_published: 0,
      recurring_views: 0,
      recurring_likes: 0,
      recurring_comments: 0,
      levels: deliveryLevels,
    },
    totals: {
      ...totals(contents),
      analysis_posts: analysisPosts,
    },
  };
}
