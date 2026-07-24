#!/usr/bin/env python3
"""
Script to systematically fix all remaining API routes for Phase 4C improvements
"""

import os
import re

def fix_catch_error_any(file_path):
    """Replace catch (error: any) with catch (error) and use ApiError.handle()"""
    with open(file_path, 'r') as f:
        content = f.read()

    # Add ApiError import if not present and file has validateBody
    if 'validateBody' in content and "import { ApiError }" not in content:
        content = re.sub(
            r"(import .* from '@/lib/logger')",
            r"\1\nimport { ApiError } from '@/lib/api-error'",
            content
        )

    # Replace catch (error: any) with catch (error)
    content = re.sub(r'catch \(error: any\)', 'catch (error)', content)

    # Replace manual error handling with ApiError.handle() in main catch blocks
    # This is a simplified pattern - manual review may be needed
    pattern = r'} catch \(error\) \{\s+log\.error\([^,]+,\s*error\)\s+return NextResponse\.json\(\s*\{\s*error:\s*[\'"]([^\'\"]+)[\'\"].*?\}\s*,\s*\{\s*status:\s*500\s*\}\s*\)'

    def replace_with_api_error(match):
        error_message = match.group(1)
        # Extract module name from logger
        module_match = re.search(r"createLogger\('([^']+)'\)", content)
        module = module_match.group(1) if module_match else 'api'
        return f"}} catch (error) {{\n    return ApiError.handle(error, '{module}', '{error_message}')"

    content = re.sub(pattern, replace_with_api_error, content, flags=re.DOTALL)

    with open(file_path, 'w') as f:
        f.write(content)

    return True

def fix_validation_data(file_path):
    """Replace body destructuring with validation.data destructuring"""
    with open(file_path, 'r') as f:
        content = f.read()

    # Pattern: const { ... } = body  (after validation check)
    # Replace with: const { ... } = validation.data
    pattern = r'(const validation = validateBody\([^)]+\)[^\n]+\n\s+if \(!validation\.success\)[^\}]+\}\s*\n\s+)(const \{[^}]+\} = )body'
    content = re.sub(pattern, r'\1\2validation.data', content)

    with open(file_path, 'w') as f:
        f.write(content)

    return True

# List of API route files to fix
api_files = [
    '/opt/invoice-system/src/app/api/users/bulk-actions/route.ts',
    '/opt/invoice-system/src/app/api/users/bulk/route.ts',
    '/opt/invoice-system/src/app/api/saldos/crear/route.ts',
    '/opt/invoice-system/src/app/api/saldos/[id]/route.ts',
    '/opt/invoice-system/src/app/api/settings/notifications/route.ts',
    '/opt/invoice-system/src/app/api/settings/notifications/test/route.ts',
    '/opt/invoice-system/src/app/api/auth/password-recovery/request/route.ts',
    '/opt/invoice-system/src/app/api/auth/password-recovery/reset/route.ts',
]

print("Fixing remaining API routes...")

for file_path in api_files:
    if os.path.exists(file_path):
        print(f"Processing {file_path}...")
        fix_validation_data(file_path)
        fix_catch_error_any(file_path)
    else:
        print(f"Warning: {file_path} not found")

print("Done!")
