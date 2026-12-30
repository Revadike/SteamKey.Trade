import EResult from 'npm:steam-user/enums/EResult.js';
import { steamID } from 'npm:steam-user/components/helpers.js';
import { resolveRegion } from './region.js';

const PROFILE_FIELDS = ['displayName', 'customUrl', 'region', 'avatar', 'background'];
const SHARED_ASSET_BASE = 'https://shared.steamstatic.com/community_assets/images/';

/**
 * Make a request to Steam Web API
 *
 * @param {string} iface - The WebAPI interface that you want to use
 * @param {string} method - The WebAPI method that you want to use
 * @param {string} version - The version of the WebAPI to use
 * @param {Object} config - Fetch config
 *
 * @return {Promise<Object>} - The response from the WebAPI
 * @throws {Error} - If the request fails
 */
export const steamApiRequest = async (iface, method, version = 'v1', config = {}) => {
  const url = new URL(`https://api.steampowered.com/${iface}/${method}/${version}`);
  const params = new URLSearchParams({
    ...config.params,
    key: Deno.env.get('STEAM_API_KEY')
  });
  url.search = params.toString();

  const response = await fetch(url, {
    ...config,
    headers: {
      ...config.headers
    }
  });

  const error = new Error();
  error.status = response.status;

  if (response.status !== 200) {
    error.message = `HTTP error ${response.status}`;
    throw error;
  }

  if (response.headers.get('x-eresult')) {
    error.eresult = parseInt(response.headers.get('x-eresult'), 10);

    if (error.eresult !== EResult.OK) {
      error.message = response.headers.get('x-error_message') || EResult[error.eresult];
      throw error;
    }
  }

  const contentType = response.headers.get('content-type');
  if (contentType && !contentType.includes('application/json')) {
    error.message = `Invalid content type: ${contentType}`;
    throw error;
  }

  const data = await response.json();
  if (data?.response) {
    return data.response;
  }

  return data;
};

const normalizeCustomUrl = (value) => {
  const slug = String(value || '')
    .trim()
    .replace(/^\/+|\/+$/g, '');

  if (!/^[a-zA-Z0-9_-]{1,32}$/.test(slug) || /^76561\d{12}$/.test(slug)) {
    return null;
  }

  return slug;
};

const getCustomUrl = (profileUrl) => {
  try {
    const match = new URL(profileUrl).pathname.match(/^\/id\/([^/]+)\/?$/i);
    return match ? normalizeCustomUrl(decodeURIComponent(match[1])) : null;
  } catch {
    return null;
  }
};

const fetchJson = async (url) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Steam request failed (${response.status})`);
  }

  return response.json();
};

const fetchOfficialProfile = async (steamId) => {
  const { players } = await steamApiRequest('ISteamUser', 'GetPlayerSummaries', 'v2', {
    params: { steamids: steamId }
  });
  const player = players?.[0];
  if (!player) {
    throw new Error('Steam player summary not found');
  }

  return {
    displayName: player.personaname || null,
    customUrl: getCustomUrl(player.profileurl),
    region: resolveRegion(player.loccountrycode),
    avatar: player.avatarfull || player.avatarmedium || player.avatar || null,
    isPublic: typeof player.communityvisibilitystate === 'number'
      ? player.communityvisibilitystate === 3
      : null
  };
};

const fetchOfficialBackground = async (steamId) => {
  const { profile_background: background } = await steamApiRequest('IPlayerService', 'GetProfileBackground', 'v1', {
    params: { steamid: steamId }
  });

  if (!background || background.movie_webm || background.movie_mp4 || !/^(?:items|community_assets)\//i.test(background.image_large || '')) {
    return null;
  }

  return `${SHARED_ASSET_BASE}${background.image_large.replace(/^\/+/, '')}`;
};

const fetchResolvedProfile = async (steamId) => {
  const query = `steamids=${encodeURIComponent(steamId)}`;
  let lastError;

  for (const host of ['https://steamcommunity.com', 'https://community.cloudflare.steamstatic.com']) {
    try {
      const [user] = await fetchJson(`${host}/actions/ajaxresolveusers?${query}`);
      if (!user) {
        throw new Error('Steam user not found');
      }

      const avatar = user.avatar_url && !/^0+$/.test(user.avatar_url)
        ? `https://avatars.steamstatic.com/${user.avatar_url}_full.jpg`
        : null;

      return {
        displayName: user.persona_name || null,
        customUrl: normalizeCustomUrl(user.profile_url),
        region: resolveRegion(user.country),
        avatar
      };
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
};

const fetchMiniprofile = async (steamId) => {
  const accountId = steamID(steamId).accountid;
  const data = await fetchJson(`https://steamcommunity.com/miniprofile/${accountId}/json/`);

  return {
    displayName: data.persona_name || null,
    avatar: data.avatar_url || null
  };
};

const tryFetch = async (source) => {
  try {
    return await source();
  } catch (error) {
    console.warn(`Steam profile source failed: ${error.message}`);
    return null;
  }
};

/**
 * Fetches public Steam profile details and the equipped static profile background.
 *
 * @param {string} steamId - The user's SteamID64.
 * @returns {Promise<{ displayName: string|null, customUrl: string|null, region: string|null, avatar: string|null, background: string|null, isPublic: boolean|null }>}
 * @throws {Error} When no Steam profile source returns any data.
 */
export const getSteamProfile = async (steamId) => {
  if (!steamId) {
    throw new Error('Steam ID is required');
  }

  const id = String(steamId).trim();
  const profile = {
    displayName: null,
    customUrl: null,
    region: null,
    avatar: null,
    background: null,
    isPublic: null
  };

  const merge = (source) => {
    for (const key of PROFILE_FIELDS) {
      profile[key] ||= source?.[key] || null;
    }
    profile.isPublic ??= typeof source?.isPublic === 'boolean' ? source.isPublic : null;
  };

  const [official, background] = await Promise.all([
    tryFetch(() => fetchOfficialProfile(id)),
    tryFetch(() => fetchOfficialBackground(id))
  ]);

  merge(official);
  profile.background ||= background;

  if (!profile.displayName || !profile.avatar || !profile.region || !profile.customUrl) {
    merge(await tryFetch(() => fetchResolvedProfile(id)));
  }

  if (!profile.displayName || !profile.avatar) {
    merge(await tryFetch(() => fetchMiniprofile(id)));
  }

  if (!Object.values(profile).some(Boolean)) {
    throw new Error('Could not load your Steam profile. Make sure your Steam profile is public at https://steamcommunity.com/my/edit/settings.');
  }

  return profile;
};
