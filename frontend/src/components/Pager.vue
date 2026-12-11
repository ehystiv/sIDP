<script setup lang="ts">
import { computed } from 'vue';
import { Button } from '@/components/ui/button';

const props = defineProps<{ page: number; pageSize: number; total: number }>();
const emit = defineEmits<{ 'update:page': [page: number] }>();

const pages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)));
</script>

<template>
  <div v-if="pages > 1" class="flex items-center justify-end gap-2 text-sm">
    <span class="text-muted-foreground">Pagina {{ page }} di {{ pages }} ({{ total }} elementi)</span>
    <Button
      size="sm"
      variant="outline"
      :disabled="page <= 1"
      @click="emit('update:page', page - 1)"
    >
      Precedente
    </Button>
    <Button
      size="sm"
      variant="outline"
      :disabled="page >= pages"
      @click="emit('update:page', page + 1)"
    >
      Successiva
    </Button>
  </div>
</template>
