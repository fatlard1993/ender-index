/**
 * After data-push replays a writer's commit onto the data branch, settle each mod record both changed: a record is one
 * read of its repository, so it is kept whole, the branch's copy where its newest release is newer than the writer's
 * and the writer's otherwise. A crawl that read a mod before its release would else undo a fast track that read it
 * after, until the next crawl read it again.
 *
 *   bun scripts/keepNewer.js <the writer's commit> <the branch's commit> < paths
 *
 * Run in the data checkout, with the paths of data/ both changed on stdin, one to a line.
 */
import { newestPublished } from '../src/record';

/** The copy to keep of a record two writers changed: `branch` only when its newest release is the newer. */
export const keptCopy = (writer, branch) => (newestPublished(branch) > newestPublished(writer) ? 'branch' : 'writer');

const copyAt = async (commit, path) => {
	const child = Bun.spawn(['git', 'show', `${commit}:${path}`], { stdout: 'pipe', stderr: 'ignore' });
	const [text, code] = await Promise.all([child.stdout.text(), child.exited]);

	return code === 0 ? text : undefined;
};

if (import.meta.main) {
	const [writerCommit, branchCommit] = process.argv.slice(2);
	const paths = (await Bun.stdin.text()).split('\n').filter(Boolean);

	for (const path of paths) {
		const [writer, branch] = await Promise.all([copyAt(writerCommit, path), copyAt(branchCommit, path)]);

		// A side that deleted it was settled by the replay, as that writer left it
		if (writer === undefined || branch === undefined) continue;

		const kept = keptCopy(JSON.parse(writer), JSON.parse(branch)) === 'branch' ? branch : writer;

		await Bun.write(path, kept);
		if (kept === branch) console.log(`${path}: kept as the branch has it, with a newer release than this writer read`);
	}
}
