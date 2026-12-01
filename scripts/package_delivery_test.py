from contextlib import redirect_stdout
import importlib.util
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

spec = importlib.util.spec_from_file_location('delivery', Path(__file__).with_name('package-delivery.py'))
delivery = importlib.util.module_from_spec(spec)
spec.loader.exec_module(delivery)


class DeliverySecurityTest(unittest.TestCase):
    def test_archive_excludes_build_output_keys_backups_and_symlinks(self):
        with TemporaryDirectory() as source, TemporaryDirectory() as target:
            root = Path(source)
            files = {
                'README.md': 'Source instructions',
                'src/main.ts': 'export const demo = true;',
                'apikey.example.txt': 'KAKAO_JAVASCRIPT_KEY=',
                'apikey.txt': 'KAKAO_JAVASCRIPT_KEY=PublicBrowserFixture',
                'apikey.txt.bak': 'PublicBrowserFixture',
                '.env.production': 'PRIVATE_SECRET=ServerCredentialFixture',
                'dist/assets/main.js': 'PublicBrowserFixture',
                'nested/server.pem': 'ServerCredentialFixture',
                '.git/config': 'private repository settings',
                '.openai/hosting.json': '{}',
                'data/raw/sample.csv': 'local input',
                'src/snapshot/local.json': '{}',
                'public/data/boundary.geojson': '{}',
                'public/photos/example.png': 'local image',
                'public/seongnam-parks-preview.png': 'local preview',
            }
            for name, value in files.items():
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(value)
            (root / 'linked-source.ts').symlink_to(root / 'apikey.txt')
            archive_path = Path(target) / 'delivery.zip'
            with patch.object(delivery, 'ROOT', root), patch.dict('os.environ', {}, clear=True), redirect_stdout(StringIO()):
                delivery.package(archive_path)
            with ZipFile(archive_path) as archive:
                names = {str(Path(name).relative_to(root.name)) for name in archive.namelist()}
                self.assertEqual(names, {'README.md', 'src/main.ts', 'apikey.example.txt'})
                self.assertFalse(any(b'PublicBrowserFixture' in archive.read(name) for name in archive.namelist()))

    def test_hardcoded_source_credential_stops_delivery_without_printing_it(self):
        with TemporaryDirectory() as source, TemporaryDirectory() as target:
            root = Path(source)
            token = 'PrivateDeliveryCredentialFixture'
            (root / 'apikey.txt').write_text(f'KAKAO_ADMIN_KEY={token}')
            (root / 'notes.md').write_text(f'Accidental credential: {token}')
            archive_path = Path(target) / 'delivery.zip'
            with patch.object(delivery, 'ROOT', root), patch.dict('os.environ', {}, clear=True):
                with self.assertRaises(SystemExit) as error:
                    delivery.package(archive_path)
            self.assertNotIn(token, str(error.exception))
            self.assertFalse(archive_path.exists())


if __name__ == '__main__':
    unittest.main()
