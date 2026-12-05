export function distribute(files, packageCount) {
  const packages = Array.from({ length: packageCount }, () => ({
    files: [],
    size: 0,
  }));

  const ordered = [...files].sort((a, b) => b.size - a.size);

  for (const file of ordered) {
    let target = packages[0];
    for (const group of packages) {
      if (group.size < target.size) target = group;
    }
    target.files.push(file.name);
    target.size += file.size;
  }

  return packages;
}