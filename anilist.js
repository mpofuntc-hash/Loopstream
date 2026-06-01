require("dotenv").config({ path: ".env.local" });
require("dotenv").config();
const { GraphQLClient, gql } = require("graphql-request");

const client = new GraphQLClient("https://graphql.anilist.co", {
  headers: process.env.ANILIST_API_KEY
    ? { authorization: `Bearer ${process.env.ANILIST_API_KEY}` }
    : {}
});

async function fetchAniListMetadata(searchTitle) {
  const query = gql`
    query ($search: String) {
      Media(search: $search, type: ANIME) {
        id
        title { romaji english native }
        description(asHtml: false)
        startDate { year }
        episodes
        genres
        tags { name rank isGeneralSpoiler isMediaSpoiler }
        bannerImage
        coverImage { extraLarge large }
        trailer { id site }
      }
    }
  `;

  const data = await client.request(query, { search: searchTitle });
  const media = data?.Media;
  if (!media) throw new Error(`No AniList match found for "${searchTitle}".`);

  return {
    anilistId: media.id,
    title: media.title?.english || media.title?.romaji || media.title?.native || searchTitle,
    genre: media.genres || [],
    trailerUrl: buildTrailerUrl(media.trailer),
    synopsis: media.description || "",
    year: media.startDate?.year || null,
    episodes: media.episodes || null,
    tags: (media.tags || [])
      .filter(tag => !tag.isGeneralSpoiler && !tag.isMediaSpoiler)
      .sort((a, b) => Number(b.rank || 0) - Number(a.rank || 0))
      .slice(0, 8)
      .map(tag => tag.name),
    bannerUrl: media.bannerImage || media.coverImage?.extraLarge || media.coverImage?.large || "",
    posterUrl: media.coverImage?.extraLarge || media.coverImage?.large || media.bannerImage || ""
  };
}

function buildTrailerUrl(trailer) {
  if (!trailer?.id) return "";
  if (String(trailer.site).toLowerCase() === "youtube") {
    return `https://www.youtube.com/watch?v=${trailer.id}`;
  }
  return "";
}

module.exports = {
  fetchAniListMetadata
};
