// The board page pins XCPCIO 0.98 carrying the plugin's desktop layout and award policy (assets/).
// Its data source is a board document, while a contest archive is an ICPC CDP package (the ZIP that
// lib/cdp.ts writes upstream). This turns an unpacked package into that document, so ranking, ties
// and first solves stay in the upstream engine and only the data source differs from Hydro.

/** Sent for problems without a CDP colour; the board draws those headers like the other headers. */
export const UNSET_PROBLEM_COLOR = '#e2e8f0';
/** A submission whose judgement has not finished: the board shows it as pending, no penalty. */
const PENDING = new Set(['WAITING', 'JUDGING', 'COMPILING', 'FETCHED']);

/** SPEC RELTIME (`h:mm:ss.uuu`) as milliseconds, or null. */
export function parseRelTime(value) {
    const match = /^(-)?(\d+):([0-5]\d):([0-5]\d)(?:\.(\d{1,3}))?$/.exec(String(value ?? '').trim());
    if (!match) return null;
    const ms = ((+match[2] * 60 + +match[3]) * 60 + +match[4]) * 1000 + (match[5] ? +match[5].padEnd(3, '0') : 0);
    return match[1] ? -ms : ms;
}

const parseTime = (value) => (typeof value === 'string' && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null);
const hexColor = (value) => {
    const hex = typeof value === 'string' ? /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())?.[1] : undefined;
    return hex ? `#${hex.length === 3 ? hex.replace(/./g, '$&$&') : hex}` : null;
};

/**
 * Keep what a package says about the contest: either the per-collection JSON files, or the event feed
 * alone (ICPC Tools writes the whole contest as one `event-feed.ndjson`).
 */
export function collectFiles(entries) {
    const files = {};
    for (const [path, content] of entries) {
        const parts = String(path).replace(/\\/g, '/').split('/').filter(Boolean);
        if (parts.length > 2) continue;
        const name = parts.at(-1);
        if (name === 'event-feed.ndjson') { files.feed = typeof content === 'string' ? content : new TextDecoder().decode(content); continue; }
        const json = /^(contest|state|judgement-types|problems|groups|organizations|teams|submissions|judgements|awards)\.json$/.exec(name);
        if (json) files[json[1]] = typeof content === 'string' ? JSON.parse(content) : content;
    }
    return files;
}

/**
 * The feed replays the contest from the beginning; the newest version of each record wins, in the
 * shapes the rest of this module reads. A feed event for a collection carries one record.
 */
export function readFeed(text) {
    const data = {};
    for (const line of String(text).split('\n')) {
        if (!line.trim()) continue;
        let event;
        try { event = JSON.parse(line); } catch { continue; }
        if (!event?.type) continue;
        if (event.type === 'contest' || event.type === 'state') { data[event.type] = event.data; continue; }
        const collection = (data[event.type] ||= []);
        const key = String(event.id ?? event.data?.id ?? '');
        const index = collection.findIndex((record) => String(record?.id) === key);
        if (key && index >= 0) collection[index] = event.data; else collection.push(event.data);
    }
    return data;
}

/** A package's own files, or the feed when that is all it has (feed records are authoritative). */
export function packageData(files) {
    return files.feed ? readFeed(files.feed) : files;
}

/**
 * Medals and first solves, taken from the package's award list. Two shapes exist:
 *
 *   gold-medal / silver-medal / bronze-medal           one set of medal places for the whole board
 *   medal-<n>-<tier>-<group>                           one set per board (`group-1`, `group-2`…)
 *
 * The counts are places; the award policy applies them to the board they belong to.
 */
export function contestAwards(awards) {
    const list = Array.isArray(awards) ? awards : [];
    const tiers = ['gold', 'silver', 'bronze'];
    const rules = {
        // Hydro's own ranking rule (penalty in seconds, equal penalty shares a place).
        tieBreak: 'hydro', firstSolve: list.some((award) => String(award.id).startsWith('first-to-solve-')),
        // 打星 teams take no medal, on any board: only official places are awarded here.
        unofficialMedals: false, unofficialFirstSolve: true,
    };
    // `gold-medal` style: the same places on every board.
    const plain = Object.fromEntries(tiers.map((tier) => [tier, list
        .filter((award) => String(award.id) === `${tier}-medal`)
        .reduce((sum, award) => sum + (award.team_ids || []).length, 0)]));
    // `medal-<n>-<tier>-<group>` style: places per board, keyed by that board's group id.
    const perBoard = new Map();
    for (const award of list) {
        const match = /^medal-\d+-([a-z]+)-(.+)$/.exec(String(award.id));
        if (!match) continue;
        const [, tier, group] = match;
        if (!tiers.includes(tier)) continue;
        const counts = perBoard.get(group) || { gold: 0, silver: 0, bronze: 0 };
        counts[tier] += (award.team_ids || []).length;
        perBoard.set(group, counts);
    }

    // Every other award (最佳女队, 首杀, 顽强拼搏…) is shown as a line under the board, with its teams.
    // First-solve awards stay out: the board already marks them on the problem cells.
    const named = (nameOfTeam) => list
        .filter((award) => !/^(gold|silver|bronze)-medal$/.test(String(award.id)) && !/^medal-\d+-/.test(String(award.id)))
        .filter((award) => !String(award.id).startsWith('first-to-solve'))
        .map((award) => ({
            name: String(award.citation || award.id),
            teams: (award.team_ids || []).map(nameOfTeam).filter(Boolean),
        }))
        .filter((award) => award.teams.length > 0);
    return { plain, perBoard, rules, named };
}

/** The medal places for one board: its own when the package lists them, else the package-wide ones. */
export function medalPlacesFor(awards, groupIds, boardName = (id) => id) {
    for (const id of groupIds) {
        const own = awards.perBoard.get(id);
        if (own) return own;
    }
    // The package named its boards by group id; find the one that resolves to this board.
    for (const [id, counts] of awards.perBoard) if (boardName(id) === groupIds[0]) return counts;
    // A package that only lists medals per board still needs the main board: unless it says
    // otherwise, the main board is the official one (打星 teams never displace the places there).
    if (awards.perBoard.has('official')) return awards.perBoard.get('official');
    // `gold-medal` style is one set of places for the contest. It applies to the main board and to the
    // official one; a board the package never mentions (大一队伍, 女生队伍…) has no medals, so its
    // ranks stay plain instead of borrowing the contest's places.
    const contestWide = groupIds.includes('official') || groupIds.length === 0;
    return contestWide ? awards.plain : NO_MEDALS;
}

/** A board without medals. */
const NO_MEDALS = Object.freeze({ gold: 0, silver: 0, bronze: 0 });

/** The board document for one unpacked CDP package (its own files, or a package that is a feed only). */
export function buildBoardDocument(files) {
    const data = packageData(files);
    const contest = data.contest || {};
    const state = data.state || {};
    const started = parseTime(state.started) ?? parseTime(contest.start_time);
    if (started === null) throw new Error('CDP 包缺少 contest.json 的 start_time');
    const duration = typeof contest.duration === 'number' ? contest.duration * 60_000 : parseRelTime(contest.duration) ?? 0;
    const ended = parseTime(state.ended) ?? started + duration;
    const endedAt = Math.max(started, ended);
    // The board charges a rejected submission `contest.penalty` seconds (its own default is 1200).
    // `penalty_time` is a RELTIME string in a Hydro export and a plain number of minutes in an ICPC
    // Tools feed; the board wants seconds either way.
    const penaltySeconds = typeof contest.penalty_time === 'number'
        ? Math.round(contest.penalty_time * 60)
        : Math.round((parseRelTime(contest.penalty_time) ?? 1_200_000) / 1000);

    const problems = (data.problems || []).slice().sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0));
    // Board columns are problem positions, so records are indexed by that position.
    const positionOf = new Map(problems.map((problem, index) => [String(problem.id), index]));
    // The board draws one tab per group it is given, so a package's own groups are kept as they are —
    // 大一队伍 and 女生队伍 of a contest are boards of their own. Hydro's `official` / `unofficial` keep
    // their ids. A feed names its groups freely and a team may sit in a group named after another one
    // (`group-1` called "observers"), so an entry that only stands for another is folded into it.
    const rawGroups = (data.groups || []).map((group) => ({ id: String(group.id), name: String(group.name || group.id) }));
    const nameOfGroup = new Map(rawGroups.map((group) => [group.id, group.name]));
    const isUnofficial = (id) => id === 'unofficial' || /^(observers|打星队伍)$/.test(nameOfGroup.get(id) ?? '')
        || (nameOfGroup.get(id) ?? '').includes('打星') || (nameOfGroup.get(id) ?? '') === '非正式参赛';
    const isOfficial = (id) => id === 'official' || /^(participants|正式队伍)$/.test(nameOfGroup.get(id) ?? '')
        || nameOfGroup.get(id) === '正式参赛';
    const groups = {};
    for (const group of rawGroups) {
        // An alias (`group-1` = "observers") is not a board of its own: it repeats the group it names.
        const alias = /^(observers|participants|group-\d+)$/.test(group.id) || rawGroups.some((other) => other.id !== group.id && other.id === group.name);
        const id = isUnofficial(group.id) ? 'unofficial' : isOfficial(group.id) ? 'official' : group.id;
        if (alias && groups[id]) continue;
        groups[id] = groups[id] || group.name;
    }
    if (!Object.keys(groups).length) groups.official = '正式参赛';
    // A package's awards name their own board (`medal-1-gold-group-1`), so say which board each of its
    // groups is, and use that id for the board so the package's medals can be found again.
    const boardOf = new Map();
    for (const group of rawGroups) boardOf.set(group.id, isUnofficial(group.id) ? 'unofficial' : 'official');
    const boardGroup = (board) => {
        for (const [id, name] of boardOf) if (name === board && /^group-\d+$/.test(id)) return id;
        return undefined;
    };
    /** The group ids a board can be known by in this package's award list. */
    const groupIdsOf = (board) => [boardGroup(board), board].filter(Boolean);
    const organization = new Map((data.organizations || []).map((org) => [String(org.id), String(org.formal_name || org.name || '')]));
    const teams = (data.teams || []).map((team) => ({
        team_id: String(team.id), name: String(team.display_name || team.name || team.label || team.id),
        organization: organization.get(String(team.organization_id)) || '',
        // Every board the team belongs to, so 大一队伍 / 女生队伍 are found again; aliases fold into
        // the group they name, and a team with no group shows on the official board.
        group: [...new Set((team.group_ids || []).map(String).map((id) => (isUnofficial(id) ? 'unofficial' : isOfficial(id) ? 'official' : id))
            .filter((id) => id in groups))],
        // Which school the team counts for in school ranks (assets/award-policy.mjs).
        tag: [`hydro:school:${String(team.organization_id ?? team.id)}`],
    }));

    const verdictOf = new Map((data.judgements || []).filter((judgement) => judgement.current !== false)
        .map((judgement) => [String(judgement.submission_id), String(judgement.judgement_type_id)]));
    // CDP penalties are the judgement type's own (`penalty` is true where a wrong answer costs 20 minutes).
    const penaltyFree = new Map((data['judgement-types'] || []).map((type) => [String(type.id), type.penalty !== true]));
    const languages = new Map((data.languages || []).map((language) => [String(language.id), String(language.name || language.id)]));
    const submissions = [];
    for (const record of data.submissions || []) {
        const problem = positionOf.get(String(record.problem_id));
        const timestamp = parseTime(record.time);
        // A record for a problem outside the list cannot be drawn.
        if (problem === undefined || timestamp === null) continue;
        const verdict = verdictOf.get(String(record.id));
        const status = verdict === undefined || PENDING.has(verdict) ? 'PENDING'
            : verdict === 'AC' || verdict === 'CORRECT' ? 'CORRECT' : verdict;
        submissions.push({
            submission_id: String(record.id), team_id: String(record.team_id), problem_id: problem,
            timestamp: timestamp - started, status,
            // The engine charges every rejected status 20 minutes; a free verdict (CE, PE…) is an ignored
            // record there, which is what the package's own penalty table says.
            ...(verdict !== undefined && penaltyFree.get(verdict) === true && status !== 'PENDING' && status !== 'CORRECT' ? { is_ignore: true } : {}),
            ...(languages.has(String(record.language_id)) ? { language: languages.get(String(record.language_id)) } : {}),
        });
    }
    submissions.sort((a, b) => a.timestamp - b.timestamp);

    // Every board the switcher offers uses the main board's award rules; the policy needs them per group.
    const awards = contestAwards(data.awards);
    const groupsOrDefault = Object.keys(groups).length ? groups : { official: '正式参赛', unofficial: '非正式参赛' };
    // Each board gets the places the package lists for it, or the package-wide ones when it lists none.
    const boardName = (groupId) => boardOf.get(groupId) ?? groupId;
    const teamName = new Map(teams.map((team) => [team.team_id, team.name]));
    const nameOfTeam = (id) => teamName.get(String(id));
    // The special awards sit under the board; they belong to the contest, not to one board.
    const specialAwards = awards.named(nameOfTeam);
    const medalFor = (id) => ({ ...(id === 'all'
        ? medalPlacesFor(awards, ['official'], boardName)
        : medalPlacesFor(awards, groupIdsOf(id), boardName)), hydroAwards: awards.rules, ...(id === 'all' ? { hydroSpecialAwards: specialAwards } : {}) });
    return {
        contest: {
            contest_name: String(contest.formal_name || contest.name || 'Contest'),
            start_time: Math.floor(started / 1000), end_time: Math.floor(endedAt / 1000),
            // A finished contest: the archive already holds the whole event, thawed or not.
            frozen_time: 0,
            problem_quantity: problems.length,
            problem_id: problems.map((problem) => String(problem.label ?? problem.ordinal)),
            penalty: penaltySeconds, organization: '学校',
            status_time_display: { correct: true, incorrect: true, pending: true },
            balloon_color: problems.map((problem) => {
                const color = hexColor(problem.rgb) ?? hexColor(problem.color);
                return { color: '#000', background_color: color ?? UNSET_PROBLEM_COLOR, hydro_unset: color === null };
            }),
            group: groupsOrDefault,
            // The engine always offers an `all` board first, so it needs the rules as well.
            medal: { all: medalFor('all'), ...Object.fromEntries(Object.keys(groupsOrDefault).map((id) => [id, medalFor(id)])) },
            options: {
                disable_pending_page: true, enable_organization: true,
                submission_timestamp_unit: 'millisecond', calculation_of_penalty: 'in_seconds',
            },
        },
        teams,
        submissions,
    };
}
