"""Smart clipboard: folders, titles, pins, search, bulk actions and the schema v5 migration."""
import sqlite3
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

import app_db
from tests.test_clipboard import ClipboardRouteTests


class SmartClipboardStoreTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / 'private' / 'platform.sqlite3'
        self.db_patch = patch.object(app_db, 'DB_PATH', self.path)
        self.db_patch.start()
        app_db.init()

    def tearDown(self):
        self.db_patch.stop()
        self.temp.cleanup()

    def ids(self, **kwargs):
        return [item['id'] for item in app_db.clipboard_list(**kwargs)['items']]

    # Folders

    def test_folder_create_rename_delete_and_counts(self):
        work = app_db.clipboard_folder_create('  Work  ')
        self.assertEqual(work['name'], 'Work')
        ideas = app_db.clipboard_folder_create('Ideas')
        entry = app_db.clipboard_save('note')
        app_db.clipboard_update(entry['id'], {'folderId': work['id']})
        self.assertEqual([(f['name'], f['count']) for f in app_db.clipboard_folders()], [('Ideas', 0), ('Work', 1)])
        renamed = app_db.clipboard_folder_rename(work['id'], 'Projects')
        self.assertEqual((renamed['name'], renamed['count']), ('Projects', 1))
        self.assertEqual(app_db.clipboard_item(entry['id'])['folderName'], 'Projects')
        app_db.clipboard_folder_delete(ideas['id'])
        self.assertEqual([f['name'] for f in app_db.clipboard_folders()], ['Projects'])

    def test_folder_names_are_unique_ignoring_case_and_validated(self):
        app_db.clipboard_folder_create('Work')
        with self.assertRaises(app_db.ClipboardConflict):
            app_db.clipboard_folder_create('work')
        other = app_db.clipboard_folder_create('Personal')
        with self.assertRaises(app_db.ClipboardConflict):
            app_db.clipboard_folder_rename(other['id'], 'WORK')
        for bad in ('', '   ', None, 5, 'x' * (app_db.MAX_CLIPBOARD_FOLDER_NAME + 1)):
            with self.assertRaises(ValueError):
                app_db.clipboard_folder_create(bad)
        with self.assertRaises(app_db.ClipboardNotFound):
            app_db.clipboard_folder_rename(999, 'Missing')
        with self.assertRaises(app_db.ClipboardNotFound):
            app_db.clipboard_folder_delete(999)

    def test_folder_limit(self):
        with patch.object(app_db, 'MAX_CLIPBOARD_FOLDERS', 2):
            app_db.clipboard_folder_create('A')
            app_db.clipboard_folder_create('B')
            with self.assertRaises(app_db.ClipboardConflict):
                app_db.clipboard_folder_create('C')

    def test_deleting_a_folder_keeps_its_entries_even_past_the_history_limit(self):
        folder = app_db.clipboard_folder_create('Products')
        kept = app_db.clipboard_save('keep me')
        app_db.clipboard_update(kept['id'], {'folderId': folder['id']})
        result = app_db.clipboard_folder_delete(folder['id'])
        self.assertEqual(result, {'deleted': 1, 'released': 1})
        item = app_db.clipboard_item(kept['id'])
        self.assertEqual((item['text'], item['folderId']), ('keep me', None))
        with patch.object(app_db, 'MAX_CLIPBOARD_HISTORY', 2):
            for index in range(5):
                app_db.clipboard_save(f'later {index}')
        self.assertIsNotNone(app_db.clipboard_item(kept['id']))

    def test_move_between_folders_and_out_of_folders(self):
        a = app_db.clipboard_folder_create('A')
        b = app_db.clipboard_folder_create('B')
        entry = app_db.clipboard_save('moving')
        app_db.clipboard_update(entry['id'], {'folderId': a['id']})
        self.assertEqual(self.ids(view='folder', folder_id=a['id']), [entry['id']])
        app_db.clipboard_update(entry['id'], {'folderId': b['id']})
        self.assertEqual(self.ids(view='folder', folder_id=a['id']), [])
        self.assertEqual(self.ids(view='folder', folder_id=b['id']), [entry['id']])
        app_db.clipboard_update(entry['id'], {'folderId': None})
        self.assertEqual(self.ids(view='unfiled'), [entry['id']])
        self.assertEqual(self.ids(), [entry['id']])

    def test_moving_into_a_deleted_folder_fails_without_changes(self):
        folder = app_db.clipboard_folder_create('Gone')
        entry = app_db.clipboard_save('text')
        app_db.clipboard_folder_delete(folder['id'])
        with self.assertRaises(app_db.ClipboardNotFound):
            app_db.clipboard_update(entry['id'], {'folderId': folder['id'], 'title': 'not applied'})
        self.assertEqual(app_db.clipboard_item(entry['id'])['title'], '')
        with self.assertRaises(app_db.ClipboardNotFound):
            app_db.clipboard_list(view='folder', folder_id=folder['id'])

    # Pins and titles

    def test_pinned_entries_come_first_and_stay_in_all_history_and_folders(self):
        folder = app_db.clipboard_folder_create('Work')
        old = app_db.clipboard_save('old')
        new = app_db.clipboard_save('new')
        app_db.clipboard_update(old['id'], {'pinned': True, 'folderId': folder['id']})
        self.assertEqual(self.ids(), [old['id'], new['id']])
        self.assertEqual(self.ids(view='pinned'), [old['id']])
        self.assertEqual(self.ids(view='folder', folder_id=folder['id']), [old['id']])
        self.assertEqual(self.ids(sort='oldest'), [old['id'], new['id']])
        listing = app_db.clipboard_list()
        self.assertEqual(listing['counts'], {'all': 2, 'pinned': 1, 'unfiled': 1})
        self.assertEqual(listing['current']['id'], new['id'])  # pinning never changes the current clipboard
        self.assertEqual(app_db.clipboard_current()['text'], 'new')
        app_db.clipboard_update(old['id'], {'pinned': False})
        self.assertEqual(self.ids(view='pinned'), [])
        self.assertEqual(self.ids(), [new['id'], old['id']])

    def test_sorting_newest_and_oldest(self):
        first = app_db.clipboard_save('first')
        second = app_db.clipboard_save('second')
        self.assertEqual(self.ids(), [second['id'], first['id']])
        self.assertEqual(self.ids(sort='oldest'), [first['id'], second['id']])
        with self.assertRaises(ValueError):
            app_db.clipboard_list(sort='random')
        with self.assertRaises(ValueError):
            app_db.clipboard_list(view='everything')

    def test_custom_titles_never_modify_the_text(self):
        text = '  Original <b>content</b> & "quotes"\nsecond line  '
        entry = app_db.clipboard_save(text)
        updated = app_db.clipboard_update(entry['id'], {'title': '  Release   notes '})
        self.assertEqual(updated['title'], 'Release notes')
        self.assertEqual(updated['text'], text)
        self.assertEqual(app_db.clipboard_current()['text'], text)
        cleared = app_db.clipboard_update(entry['id'], {'title': ''})
        self.assertEqual((cleared['title'], cleared['autoTitle']), ('', 'Original <b>content</b> & "quotes"'))
        with self.assertRaises(ValueError):
            app_db.clipboard_update(entry['id'], {'title': 'x' * (app_db.MAX_CLIPBOARD_TITLE + 1)})
        with self.assertRaises(ValueError):
            app_db.clipboard_update(entry['id'], {'text': 'not allowed'})
        with self.assertRaises(ValueError):
            app_db.clipboard_update(entry['id'], {'pinned': 'yes'})
        with self.assertRaises(app_db.ClipboardNotFound):
            app_db.clipboard_update(999, {'title': 'missing'})

    def test_default_titles(self):
        title = app_db.clipboard_auto_title
        self.assertEqual(title('\n\n  Shopping list  \nmilk'), 'Shopping list')
        self.assertEqual(title('https://www.example.com/docs/page?x=1'), 'example.com/docs/page')
        self.assertEqual(title(''), 'Empty text')
        self.assertEqual(title('   \n\t'), 'Whitespace')
        long = title('word ' * 40)
        self.assertTrue(long.endswith('…'))
        self.assertLessEqual(len(long), 60)

    # Search

    def test_search_matches_content_titles_default_titles_and_folders_case_insensitively(self):
        folder = app_db.clipboard_folder_create('Products')
        body = app_db.clipboard_save('The QUICK brown fox')
        titled = app_db.clipboard_save('unrelated text')
        app_db.clipboard_update(titled['id'], {'title': 'Invoice Draft'})
        filed = app_db.clipboard_save('something else')
        app_db.clipboard_update(filed['id'], {'folderId': folder['id']})
        self.assertEqual(self.ids(query='quick'), [body['id']])
        self.assertEqual(self.ids(query='INVOICE'), [titled['id']])
        self.assertEqual(self.ids(query='prod'), [filed['id']])
        self.assertEqual(self.ids(query='nothing matches'), [])
        match = app_db.clipboard_list(query='invoice')['items'][0]['match']
        self.assertEqual(match, {'title': True, 'content': False, 'folder': False})

    def test_search_finds_text_far_beyond_the_preview_and_previews_around_it(self):
        entry = app_db.clipboard_save('a' * 5000 + ' needle ' + 'b' * 5000)
        item = app_db.clipboard_list(query='NEEDLE')['items'][0]
        self.assertEqual(item['id'], entry['id'])
        self.assertIn('needle', item['preview'])
        self.assertGreater(item['previewStart'], 0)
        self.assertTrue(item['truncated'])

    def test_search_handles_unicode_and_sql_special_characters(self):
        german = app_db.clipboard_save('STRASSE und Größe')
        special = app_db.clipboard_save("100% done_ok 'quoted' \\path [x]")
        self.assertEqual(self.ids(query='größe'), [german['id']])
        self.assertEqual(self.ids(query='%'), [special['id']])
        self.assertEqual(self.ids(query='_ok'), [special['id']])
        self.assertEqual(self.ids(query="'quoted'"), [special['id']])
        self.assertEqual(self.ids(query='\\path'), [special['id']])
        self.assertEqual(len(self.ids(query='   ')), 2)  # blank search shows everything

    # Bulk

    def test_bulk_move_pin_unpin_and_delete(self):
        folder = app_db.clipboard_folder_create('Ideas')
        entries = [app_db.clipboard_save(f'item {index}')['id'] for index in range(4)]
        self.assertEqual(app_db.clipboard_bulk(entries[:3] + [999], 'move', folder['id']), {'updated': 3, 'missing': 1})
        self.assertEqual(sorted(self.ids(view='folder', folder_id=folder['id'])), sorted(entries[:3]))
        self.assertEqual(app_db.clipboard_bulk(entries[:2], 'pin')['updated'], 2)
        self.assertEqual(len(self.ids(view='pinned')), 2)
        self.assertEqual(app_db.clipboard_bulk(entries[:2], 'unpin')['updated'], 2)
        self.assertEqual(app_db.clipboard_bulk(entries[:3], 'move', None)['updated'], 3)
        self.assertEqual(self.ids(view='folder', folder_id=folder['id']), [])
        self.assertEqual(app_db.clipboard_bulk([entries[0], entries[0]], 'delete'), {'updated': 1, 'missing': 0})
        self.assertEqual(len(self.ids()), 3)

    def test_bulk_validation(self):
        entry = app_db.clipboard_save('x')['id']
        for ids, action in (([], 'pin'), ('1', 'pin'), ([entry], 'explode'), (['abc'], 'pin'), ([True], 'pin'), ([0], 'pin')):
            with self.assertRaises(ValueError):
                app_db.clipboard_bulk(ids, action)
        with self.assertRaises(ValueError):
            app_db.clipboard_bulk(list(range(1, app_db.MAX_CLIPBOARD_BULK + 2)), 'pin')
        with self.assertRaises(app_db.ClipboardNotFound):
            app_db.clipboard_bulk([entry], 'move', 999)

    # Retention and clearing

    def test_history_limit_never_trims_organized_entries(self):
        pinned = app_db.clipboard_save('pinned')['id']
        titled = app_db.clipboard_save('titled')['id']
        unpinned = app_db.clipboard_save('was pinned')['id']
        app_db.clipboard_update(pinned, {'pinned': True})
        app_db.clipboard_update(titled, {'title': 'Keep'})
        app_db.clipboard_update(unpinned, {'pinned': True})
        app_db.clipboard_update(unpinned, {'pinned': False})
        with patch.object(app_db, 'MAX_CLIPBOARD_HISTORY', 2):
            for index in range(6):
                app_db.clipboard_save(f'loose {index}')
        texts = {app_db.clipboard_item(i)['text'] for i in self.ids()}
        self.assertEqual(texts, {'pinned', 'titled', 'was pinned', 'loose 5', 'loose 4'})

    def test_clear_keeps_organized_entries_unless_all(self):
        pinned = app_db.clipboard_save('pinned')['id']
        app_db.clipboard_update(pinned, {'pinned': True})
        app_db.clipboard_save('loose')
        self.assertEqual(app_db.clipboard_clear(), 1)
        self.assertEqual(self.ids(), [pinned])
        self.assertEqual(app_db.clipboard_clear('all'), 1)
        self.assertEqual(self.ids(), [])
        with self.assertRaises(ValueError):
            app_db.clipboard_clear('everything')

    def test_deleting_an_entry_updates_folder_counts(self):
        folder = app_db.clipboard_folder_create('Work')
        entry = app_db.clipboard_save('x')['id']
        app_db.clipboard_update(entry, {'folderId': folder['id']})
        app_db.clipboard_delete(entry)
        self.assertEqual(app_db.clipboard_folders()[0]['count'], 0)

    def test_concurrent_updates_from_many_threads(self):
        entry = app_db.clipboard_save('shared')['id']
        folders = [app_db.clipboard_folder_create(f'F{index}')['id'] for index in range(4)]
        errors = []

        def worker(index):
            try:
                for _ in range(10):
                    app_db.clipboard_update(entry, {'folderId': folders[index], 'title': f'T{index}', 'pinned': index % 2 == 0})
            except Exception as exc:  # pragma: no cover - reported below
                errors.append(exc)

        threads = [threading.Thread(target=worker, args=(index,)) for index in range(4)]
        for thread in threads: thread.start()
        for thread in threads: thread.join()
        self.assertEqual(errors, [])
        item = app_db.clipboard_item(entry)
        self.assertIn(item['folderId'], folders)
        self.assertEqual(sum(f['count'] for f in app_db.clipboard_folders()), 1)

    def test_persists_across_connections(self):
        folder = app_db.clipboard_folder_create('Work')
        entry = app_db.clipboard_save('persist')['id']
        app_db.clipboard_update(entry, {'folderId': folder['id'], 'pinned': True, 'title': 'Saved'})
        app_db.init()  # as on a server restart
        item = app_db.clipboard_item(entry)
        self.assertEqual((item['title'], item['pinned'], item['folderName']), ('Saved', True, 'Work'))


class ClipboardMigrationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / 'platform.sqlite3'
        self.db_patch = patch.object(app_db, 'DB_PATH', self.path)
        self.db_patch.start()

    def tearDown(self):
        self.db_patch.stop()
        self.temp.cleanup()

    def make_v4_database(self):
        db = sqlite3.connect(self.path)
        db.executescript('''
            CREATE TABLE clipboard_items (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, size INTEGER NOT NULL, created_at REAL NOT NULL);
            CREATE INDEX clipboard_items_created ON clipboard_items(created_at DESC, id DESC);
        ''')
        db.executemany('INSERT INTO clipboard_items(text,size,created_at) VALUES(?,?,?)',
                       [('old entry', 9, 100.0), ('newer entry\nwith lines', 22, 200.0)])
        db.execute('PRAGMA user_version=4')
        db.commit()
        db.close()

    def test_v4_entries_survive_the_migration_unchanged(self):
        self.make_v4_database()
        self.assertEqual(app_db.init()['schemaVersion'], app_db.SCHEMA_VERSION)
        with sqlite3.connect(self.path) as db:
            self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0], app_db.SCHEMA_VERSION)
            columns = {row[1] for row in db.execute('PRAGMA table_info(clipboard_items)')}
        self.assertTrue({'title', 'pinned_at', 'folder_id', 'updated_at', 'organized_at'} <= columns)
        listing = app_db.clipboard_list()
        self.assertEqual([item['preview'] for item in listing['items']], ['newer entry\nwith lines', 'old entry'])
        self.assertEqual([item['title'] for item in listing['items']], ['', ''])
        self.assertEqual(listing['counts'], {'all': 2, 'pinned': 0, 'unfiled': 2})
        self.assertEqual(app_db.clipboard_current()['text'], 'newer entry\nwith lines')
        self.assertIsNotNone(listing['items'][0]['updated'])

    def test_migration_is_idempotent(self):
        self.make_v4_database()
        app_db.init()
        app_db.init()
        self.assertEqual(len(app_db.clipboard_list()['items']), 2)

    def test_fresh_database_gets_the_latest_schema(self):
        app_db.init()
        folder = app_db.clipboard_folder_create('Fresh')
        self.assertEqual(folder['count'], 0)

    def test_failed_migration_rolls_back(self):
        self.make_v4_database()
        real_connect = app_db._connect

        class Failing:
            def __init__(self, db): self.db = db
            def __getattr__(self, name): return getattr(self.db, name)
            def __enter__(self): return self
            def __exit__(self, *exc): return self.db.__exit__(*exc)
            def execute(self, sql, *args):
                if sql.startswith('PRAGMA user_version=5'): raise sqlite3.OperationalError('disk I/O error')
                return self.db.execute(sql, *args)

        with patch.object(app_db, '_connect', lambda: Failing(real_connect())):
            with self.assertRaises(sqlite3.OperationalError):
                app_db.init()
        with sqlite3.connect(self.path) as db:
            self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0], 4)
            columns = {row[1] for row in db.execute('PRAGMA table_info(clipboard_items)')}
            tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        self.assertNotIn('title', columns)
        self.assertNotIn('clipboard_folders', tables)
        app_db.init()  # a later start completes the migration
        self.assertEqual(len(app_db.clipboard_list()['items']), 2)


class SmartClipboardRouteTests(ClipboardRouteTests):
    """Runs the original route tests again, plus the organize routes."""

    def test_organize_routes_require_authentication(self):
        for method, path in (('GET', '/api/clipboard/folders'), ('POST', '/api/clipboard/folders'), ('PUT', '/api/clipboard/folders/1'),
                             ('DELETE', '/api/clipboard/folders/1'), ('PUT', '/api/clipboard/history/1'), ('POST', '/api/clipboard/history/bulk')):
            status, _ = self.call(path, method, {} if method in ('POST', 'PUT') else None, auth=False)
            self.assertEqual(status, 401, (method, path))

    def test_cross_origin_mutations_are_rejected(self):
        from urllib.request import Request, urlopen
        from urllib.error import HTTPError
        request = Request(self.base + '/api/clipboard/folders', data=b'{"name":"Evil"}', method='POST',
                          headers={'Content-Type': 'application/json', 'Authorization': self.token, 'Origin': 'https://evil.example'})
        with self.assertRaises(HTTPError) as caught:
            urlopen(request, timeout=10)
        self.assertEqual(caught.exception.code, 403)
        self.assertEqual(self.call('/api/clipboard/folders')[1]['folders'], [])

    def test_full_organize_flow_over_http(self):
        status, folder = self.call('/api/clipboard/folders', 'POST', {'name': 'Work'})
        self.assertEqual(status, 201)
        self.assertEqual(self.call('/api/clipboard/folders', 'POST', {'name': 'WORK'})[0], 409)
        self.assertEqual(self.call('/api/clipboard/folders', 'POST', {'name': ''})[0], 400)
        _, entry = self.call('/api/clipboard', 'PUT', {'text': 'quarterly numbers'})
        status, item = self.call(f"/api/clipboard/history/{entry['id']}", 'PUT', {'title': 'Q3', 'pinned': True, 'folderId': folder['id']})
        self.assertEqual((status, item['title'], item['pinned'], item['folderId'], item['text']), (200, 'Q3', True, folder['id'], 'quarterly numbers'))
        status, listing = self.call(f"/api/clipboard/history?view=folder&folder={folder['id']}&q=q3")
        self.assertEqual((status, [i['id'] for i in listing['items']]), (200, [entry['id']]))
        self.assertEqual(listing['folders'][0]['count'], 1)
        self.assertEqual(self.call('/api/clipboard/history?view=folder&folder=999')[0], 404)
        self.assertEqual(self.call('/api/clipboard/history?sort=sideways')[0], 400)
        self.assertEqual(self.call('/api/clipboard/history?limit=abc')[0], 400)
        self.assertEqual(self.call(f"/api/clipboard/history/{entry['id']}", 'PUT', {'folderId': 999})[0], 404)
        self.assertEqual(self.call('/api/clipboard/history/999', 'PUT', {'title': 'x'})[0], 404)
        self.assertEqual(self.call('/api/clipboard/history/0')[0], 404)
        status, renamed = self.call(f"/api/clipboard/folders/{folder['id']}", 'PUT', {'name': 'Projects'})
        self.assertEqual((status, renamed['name']), (200, 'Projects'))
        status, bulk = self.call('/api/clipboard/history/bulk', 'POST', {'ids': [entry['id']], 'action': 'unpin'})
        self.assertEqual((status, bulk['updated']), (200, 1))
        self.assertEqual(self.call('/api/clipboard/history/bulk', 'POST', {'ids': [entry['id']], 'action': 'nuke'})[0], 400)
        status, removed = self.call(f"/api/clipboard/folders/{folder['id']}", 'DELETE')
        self.assertEqual((status, removed['released']), (200, 1))
        self.assertEqual(self.call(f"/api/clipboard/history/{entry['id']}")[1]['text'], 'quarterly numbers')
        status, cleared = self.call('/api/clipboard/history', 'DELETE')
        self.assertEqual((status, cleared['deleted'], cleared['scope']), (200, 0, 'unsorted'))  # titled entry is kept
        self.assertEqual(self.call('/api/clipboard/history?scope=bogus', 'DELETE')[0], 400)
        status, cleared = self.call('/api/clipboard/history?scope=all', 'DELETE')
        self.assertEqual((status, cleared['deleted']), (200, 1))

    def test_capabilities_advertise_organize_support(self):
        status, caps = self.call('/api/capabilities')
        self.assertEqual(status, 200)
        self.assertTrue(caps['clipboardOrganize'])


if __name__ == '__main__':
    unittest.main()
