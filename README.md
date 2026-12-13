# O Resgate do Natal

Ensaio de falas do musical de Natal da Igreja Presbiteriana Renovada de Maceió.

**Abrir:** https://pedroovascooncelos-cloud.github.io/resgate-do-natal/

## Atualizar o roteiro

```
python tools/extract.py "roteiro.pdf" app/data.js
node --test tests/*.test.js
git commit -am "Atualiza o roteiro"
git push
git subtree push --prefix app origin gh-pages
```
