export function distribute(files, packageCount) {
  if (files.length < 2 || files.length > 10) {
    throw new RangeError('Количество входных файлов должно быть от 2 до 10');
  }
  if (!Number.isInteger(packageCount) || packageCount < 2 ||
    packageCount > 5 || packageCount > files.length) {
  throw new RangeError('Число пакетов должно быть целым, от 2 до 5 и не больше числа файлов');
  }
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