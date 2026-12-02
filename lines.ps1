param(
    [string]$Path = ".",
    [string[]]$Extensions = @('.md','.tsx','.ts','.rs','.js','.jsx','.py','.go','.java','.c','.cpp','.h','.css','.html','.json','.yaml','.yml','.toml','.sh'),
    [string[]]$ExcludeDirs = @(
        # 版本控制
        '.git','.svn','.hg',
        # JS/TS 生态
        'node_modules','dist','build','out','.next','.nuxt','.turbo','.cache','coverage',
        # Rust
        'target',
        # Java/Kotlin
        'target','.gradle','.idea','.mvn',
        # C/C++/CMake
        'cmake-build-debug','cmake-build-release','CMakeFiles',
        # Python
        '__pycache__','.venv','venv','.tox','.pytest_cache','.mypy_cache','.ruff_cache',
        # 通用
        'vendor','bin','obj','.vscode','.vs','packages'
    )
)

# 把扩展名统一成小写集合，便于比较
$extSet = [System.Collections.Generic.HashSet[string]]::new(
    [string[]]($Extensions | ForEach-Object { $_.ToLower() }),
    [System.StringComparer]::OrdinalIgnoreCase
)

$files = Get-ChildItem -Path $Path -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object {
        # 1) 扩展名白名单
        $extSet.Contains($_.Extension) -and
        # 2) 路径中任意一段目录名命中排除列表则跳过
        -not ($_.FullName -split '[\\/]' | Where-Object { $ExcludeDirs -contains $_ })
    }

$totalLines = 0
$totalFiles = 0
$result = foreach ($f in $files) {
    $lines = 0
    $reader = [System.IO.File]::OpenText($f.FullName)
    try {
        while ($null -ne $reader.ReadLine()) { $lines++ }
    } finally {
        $reader.Close()
    }
    $totalLines += $lines
    $totalFiles++
    [PSCustomObject]@{
        Extension = $f.Extension.ToLower()
        File      = $f.FullName
        Lines     = $lines
    }
}

# 按扩展名汇总
$result | Group-Object Extension | ForEach-Object {
    [PSCustomObject]@{
        Extension = $_.Name
        Files     = $_.Count
        Lines     = ($_.Group | Measure-Object Lines -Sum).Sum
    }
} | Sort-Object Lines -Descending | Format-Table -AutoSize

"文件总数: $totalFiles"
"总行数  : $totalLines"


