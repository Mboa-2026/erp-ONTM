// Lance les tests dans un schéma isolé "ontm_test" (supprimé à la fin) de la base configurée.
import os from 'os';
import path from 'path';
process.env.DB_SCHEMA = 'ontm_test';
process.env.SMTP_HOST = '';
process.env.UPLOAD_DIR = path.join(os.tmpdir(), 'ontm-erp-test-uploads');
require('./e2e');
